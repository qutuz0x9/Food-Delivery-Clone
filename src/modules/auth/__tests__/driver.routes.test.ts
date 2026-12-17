import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import {
  LicenseNumberInUseError,
  NationalIdInUseError,
  PlateNumberInUseError,
  WorkingCityNotAvailableError,
} from "../../drivers/drivers.errors.js";
import type { DriverProfileResponse } from "../../drivers/index.js";
import {
  AccountNotActiveError,
  EmailAlreadyExistsError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  NotADriverError,
  PhoneNumberInUseError,
} from "../auth.errors.js";
import type { AuthService } from "../auth.service.js";
import type { LoginDriverResult, RefreshDriverResult, RegisterDriverResult } from "../auth.types.js";
import { DriverAuthController } from "../controllers/driver.controller.js";
import { buildDriverAuthRouter } from "../routes/driver.routes.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const registerBody = {
  email: "omar@example.com",
  password: "StrongPassword123!",
  phoneNumber: "+201001234567",
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  nationalId: "29204180101234",
  licenseNumber: "LIC-559213",
  licenseExpiryDate: "2027-08-30",
  workingCityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  vehicle: { vehicleType: "motorcycle", brand: "Honda", model: "CB125", plateNumber: "ABC 1234" },
};

const loginBody = { email: "omar@example.com", password: "StrongPassword123!" };

const driver: DriverProfileResponse = {
  id: "driver-1",
  firstName: "Omar",
  lastName: "Hassan",
  email: "omar@example.com",
  phoneNumber: "+201001234567",
  dateOfBirth: "1992-04-18",
  profileImageUrl: null,
  nationalId: "29204180101234",
  licenseNumber: "LIC-559213",
  licenseExpiryDate: "2027-08-30",
  workingCity: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
  status: "pending",
  availabilityStatus: "offline",
  rating: 0,
  totalDeliveries: 0,
  vehicle: null,
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: "2026-12-17T10:00:00.000Z",
};

const loggedIn = (): LoginDriverResult => ({
  driver,
  accessToken: "access-token",
  refreshToken: {
    id: "token-1",
    token: "raw-refresh-token",
    tokenHash: "refresh-token-hash",
    expiresAt: new Date(Date.now() + 7 * DAY_MS),
  },
});

const setup = ({ loginLimit = 100, registerLimit = 100 }: { loginLimit?: number; registerLimit?: number } = {}) => {
  const registerDriver = vi.fn(async (_input: unknown): Promise<RegisterDriverResult> => ({ driver }));
  const loginDriver = vi.fn(async (_input: unknown, _context: unknown): Promise<LoginDriverResult> => loggedIn());
  const refreshDriver = vi.fn(
    async (_token: string | undefined, _context: unknown): Promise<RefreshDriverResult> => ({
      accessToken: "new-access-token",
      refreshToken: { ...loggedIn().refreshToken, token: "new-raw-refresh-token" },
    }),
  );
  const logoutDriver = vi.fn(async (_token: string | undefined): Promise<void> => undefined);
  const controller = new DriverAuthController({
    registerDriver,
    loginDriver,
    refreshDriver,
    logoutDriver,
  } as unknown as AuthService, {
    secure: false,
    path: "/api/v1/auth",
  });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    "/api/v1/auth",
    buildDriverAuthRouter(
      controller,
      createRateLimiter({ windowMs: 60_000, limit: loginLimit }),
      createRateLimiter({ windowMs: 60_000, limit: registerLimit }),
    ),
  );
  app.use(errorHandler);
  return { app, registerDriver, loginDriver, refreshDriver, logoutDriver };
};

describe("POST /api/v1/auth/register/driver", () => {
  it("returns 201 with the driver profile, no token and no cookie", async () => {
    const { app, registerDriver } = setup();

    const res = await request(app).post("/api/v1/auth/register/driver").send(registerBody);

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Driver account created successfully. It is now pending approval.",
      data: { driver },
    });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(registerDriver).toHaveBeenCalledExactlyOnceWith(registerBody);
  });

  it("returns 400 VALIDATION_ERROR naming the nested vehicle field, and does not call the service", async () => {
    const { app, registerDriver } = setup();

    const res = await request(app)
      .post("/api/v1/auth/register/driver")
      .send({ ...registerBody, vehicle: { ...registerBody.vehicle, vehicleType: "boat" } });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["vehicle.vehicleType"]);
    expect(registerDriver).not.toHaveBeenCalled();
  });

  it("returns 400 on workingCityId when the service says the city is not available", async () => {
    const { app, registerDriver } = setup();
    registerDriver.mockRejectedValue(new WorkingCityNotAvailableError());

    const res = await request(app).post("/api/v1/auth/register/driver").send(registerBody);

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: { code: "VALIDATION_ERROR", fields: { workingCityId: "City not found or not active" } },
    });
  });

  it.each([
    ["email", new EmailAlreadyExistsError(), "EMAIL_ALREADY_EXISTS", "Email address is already registered"],
    ["phone", new PhoneNumberInUseError(), "VALUE_ALREADY_IN_USE", "Phone number is already registered"],
    ["national id", new NationalIdInUseError(), "VALUE_ALREADY_IN_USE", "National id is already registered"],
    ["licence", new LicenseNumberInUseError(), "VALUE_ALREADY_IN_USE", "Licence number is already registered"],
    ["plate", new PlateNumberInUseError(), "VALUE_ALREADY_IN_USE", "Plate number is already registered"],
  ])("returns 409 %s conflict with its own message", async (_name, error, code, message) => {
    const { app, registerDriver } = setup();
    registerDriver.mockRejectedValue(error);

    const res = await request(app).post("/api/v1/auth/register/driver").send(registerBody);

    expect(res.status).toBe(409);
    expect(res.body).toStrictEqual({ success: false, message, error: { code } });
  });
});

describe("POST /api/v1/auth/login/driver", () => {
  it("returns 200 with the driver and access token, and the refresh token only in a safe cookie", async () => {
    const { app, loginDriver } = setup();

    const res = await request(app).post("/api/v1/auth/login/driver").send(loginBody);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Logged in successfully",
      data: { driver, accessToken: "access-token" },
    });
    expect(res.text).not.toContain("raw-refresh-token");
    expect(loginDriver).toHaveBeenCalledExactlyOnceWith(loginBody, { ipAddress: expect.any(String) });

    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=raw-refresh-token;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/v1/auth");
    expect(cookie).toMatch(/Max-Age=60479\d|Max-Age=604800/);
  });

  it("returns 400 VALIDATION_ERROR for an invalid email and does not call the service", async () => {
    const { app, loginDriver } = setup();

    const res = await request(app)
      .post("/api/v1/auth/login/driver")
      .send({ ...loginBody, email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["email"]);
    expect(loginDriver).not.toHaveBeenCalled();
  });

  it("returns 401 INVALID_CREDENTIALS and no cookie when the service rejects the credentials", async () => {
    const { app, loginDriver } = setup();
    loginDriver.mockRejectedValue(new InvalidCredentialsError());

    const res = await request(app).post("/api/v1/auth/login/driver").send(loginBody);

    expect(res.status).toBe(401);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Invalid email or password",
      error: { code: "INVALID_CREDENTIALS" },
    });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 403 with the account status code and no cookie for a suspended account", async () => {
    const { app, loginDriver } = setup();
    loginDriver.mockRejectedValue(new AccountNotActiveError("suspended"));

    const res = await request(app).post("/api/v1/auth/login/driver").send(loginBody);

    expect(res.status).toBe(403);
    expect(res.body).toStrictEqual({
      success: false,
      message: "This account has been suspended",
      error: { code: "ACCOUNT_SUSPENDED" },
    });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 429 TOO_MANY_REQUESTS once the IP is over the limit, counting malformed attempts too", async () => {
    const { app, loginDriver } = setup({ loginLimit: 2 });

    await request(app).post("/api/v1/auth/login/driver").send({});
    await request(app).post("/api/v1/auth/login/driver").send(loginBody);
    const res = await request(app).post("/api/v1/auth/login/driver").send(loginBody);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(res.headers["retry-after"]).toEqual(expect.any(String));
    expect(loginDriver).toHaveBeenCalledTimes(1);
  });

});

describe("rate limits", () => {
  it("returns 429 on register once the IP is over the register limit, counting malformed attempts too", async () => {
    const { app, registerDriver } = setup({ registerLimit: 2 });

    await request(app).post("/api/v1/auth/register/driver").send({});
    await request(app).post("/api/v1/auth/register/driver").send(registerBody);
    const res = await request(app).post("/api/v1/auth/register/driver").send(registerBody);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(registerDriver).toHaveBeenCalledTimes(1);
  });

  it("counts register and login apart, so login attempts don't block registration", async () => {
    const { app, registerDriver } = setup({ loginLimit: 1, registerLimit: 1 });

    await request(app).post("/api/v1/auth/login/driver").send(loginBody);
    await request(app).post("/api/v1/auth/login/driver").send(loginBody);
    const res = await request(app).post("/api/v1/auth/register/driver").send(registerBody);

    expect(res.status).toBe(201);
    expect(registerDriver).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/v1/auth/refresh/driver", () => {
  it("returns 200 with only the access token in the body, and the new refresh token in the same safe cookie", async () => {
    const { app, refreshDriver } = setup();

    const res = await request(app).post("/api/v1/auth/refresh/driver").set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: "new-access-token" },
    });
    expect(refreshDriver).toHaveBeenCalledExactlyOnceWith("raw-old-token", { ipAddress: expect.any(String) });
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=new-raw-refresh-token;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/v1/auth");
  });

  it("passes undefined when there is no cookie, and answers its 401 without a cookie", async () => {
    const { app, refreshDriver } = setup();
    refreshDriver.mockRejectedValueOnce(new InvalidRefreshTokenError("missing"));

    const res = await request(app).post("/api/v1/auth/refresh/driver");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    expect(refreshDriver.mock.calls[0]?.[0]).toBeUndefined();
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("reads the token only from the cookie, never from the body", async () => {
    const { app, refreshDriver } = setup();

    await request(app).post("/api/v1/auth/refresh/driver").send({ refreshToken: "raw-body-token" });

    expect(refreshDriver.mock.calls[0]?.[0]).toBeUndefined();
  });

  it("answers 403 FORBIDDEN without a cookie when the token belongs to another role", async () => {
    const { app, refreshDriver } = setup();
    refreshDriver.mockRejectedValueOnce(new NotADriverError());

    const res = await request(app).post("/api/v1/auth/refresh/driver").set("Cookie", "refreshToken=customer-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("POST /api/v1/auth/logout/driver", () => {
  it("returns 200 with data null, passes the cookie to the service and clears the cookie", async () => {
    const { app, logoutDriver } = setup();

    const res = await request(app).post("/api/v1/auth/logout/driver").set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Logged out successfully", data: null });
    expect(logoutDriver).toHaveBeenCalledExactlyOnceWith("raw-old-token");
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
    ]);
  });

  it("needs no Authorization header, and answers 200 and clears the cookie without a cookie", async () => {
    const { app, logoutDriver } = setup();

    const res = await request(app).post("/api/v1/auth/logout/driver");

    expect(res.status).toBe(200);
    expect(logoutDriver).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^refreshToken=;/);
  });

  it("answers 500 and keeps the cookie when the service fails, so a retry can finish the logout", async () => {
    const { app, logoutDriver } = setup();
    logoutDriver.mockRejectedValueOnce(new Error("database down"));

    const res = await request(app).post("/api/v1/auth/logout/driver").set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(500);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
