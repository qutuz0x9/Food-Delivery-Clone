import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import type { RestaurantProfileResponse } from "../../restaurants/index.js";
import { BranchCityNotAvailableError } from "../../restaurants/restaurants.errors.js";
import {
  AccountNotActiveError,
  EmailAlreadyExistsError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  NotARestaurantError,
  PhoneNumberInUseError,
} from "../auth.errors.js";
import type { AuthService } from "../auth.service.js";
import type { LoginRestaurantResult, RefreshRestaurantResult, RegisterRestaurantResult } from "../auth.types.js";
import { RestaurantAuthController } from "../controllers/restaurant.controller.js";
import { buildRestaurantAuthRouter } from "../routes/restaurant.routes.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE = "/api/v1/restaurants/auth";

const branchBody = {
  label: "Ramses Branch",
  cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  street: "15 Ramses St",
  building: "Building 4",
  latitude: 30.0561,
  longitude: 31.2394,
};

const registerBody = {
  name: "Nile Grill House",
  email: "contact@nilegrill.example.com",
  password: "StrongPassword123!",
  phoneNumber: "+201234567890",
  description: "Authentic Egyptian grills and mezze.",
  branch: branchBody,
};

const loginBody = { email: "contact@nilegrill.example.com", password: "StrongPassword123!" };

const branch = {
  id: "branch-1",
  label: "Ramses Branch",
  city: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
  street: "15 Ramses St",
  building: "Building 4",
  latitude: 30.0561,
  longitude: 31.2394,
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: null,
} as const;

const restaurant: RestaurantProfileResponse = {
  id: "restaurant-1",
  name: "Nile Grill House",
  description: "Authentic Egyptian grills and mezze.",
  email: "contact@nilegrill.example.com",
  phoneNumber: "+201234567890",
  logoUrl: null,
  coverImageUrl: null,
  status: "pending",
  minimumOrderAmount: 0,
  deliveryFee: 0,
  estimatedDeliveryTime: null,
  ratingAverage: 0,
  ratingCount: 0,
  branches: [branch],
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: null,
};

const registered: RegisterRestaurantResult = {
  restaurant: {
    id: "restaurant-1",
    name: "Nile Grill House",
    email: "contact@nilegrill.example.com",
    phoneNumber: "+201234567890",
    status: "pending",
    createdAt: "2026-12-17T10:00:00.000Z",
  },
  branch,
};

const loggedIn = (): LoginRestaurantResult => ({
  restaurant,
  accessToken: "access-token",
  refreshToken: {
    id: "token-1",
    token: "raw-refresh-token",
    tokenHash: "refresh-token-hash",
    expiresAt: new Date(Date.now() + 7 * DAY_MS),
  },
});

const setup = ({ loginLimit = 100, registerLimit = 100 }: { loginLimit?: number; registerLimit?: number } = {}) => {
  const registerRestaurant = vi.fn(async (_input: unknown): Promise<RegisterRestaurantResult> => registered);
  const loginRestaurant = vi.fn(
    async (_input: unknown, _context: unknown): Promise<LoginRestaurantResult> => loggedIn(),
  );
  const refreshRestaurant = vi.fn(
    async (_token: string | undefined, _context: unknown): Promise<RefreshRestaurantResult> => ({
      accessToken: "new-access-token",
      refreshToken: { ...loggedIn().refreshToken, token: "new-raw-refresh-token" },
    }),
  );
  const logoutRestaurant = vi.fn(async (_token: string | undefined): Promise<void> => undefined);
  const controller = new RestaurantAuthController(
    { registerRestaurant, loginRestaurant, refreshRestaurant, logoutRestaurant } as unknown as AuthService,
    { secure: false, path: BASE },
  );
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    BASE,
    buildRestaurantAuthRouter(
      controller,
      createRateLimiter({ windowMs: 60_000, limit: loginLimit }),
      createRateLimiter({ windowMs: 60_000, limit: registerLimit }),
    ),
  );
  app.use(errorHandler);
  return { app, registerRestaurant, loginRestaurant, refreshRestaurant, logoutRestaurant };
};

describe("POST /api/v1/restaurants/auth/register", () => {
  it("returns 201 with the restaurant and its first branch, no token and no cookie", async () => {
    const { app, registerRestaurant } = setup();

    const res = await request(app).post(`${BASE}/register`).send(registerBody);

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant account created successfully. It is now pending approval.",
      data: registered,
    });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(registerRestaurant).toHaveBeenCalledExactlyOnceWith(registerBody);
  });

  it("returns 400 VALIDATION_ERROR naming the nested branch field, and does not call the service", async () => {
    const { app, registerRestaurant } = setup();

    const res = await request(app)
      .post(`${BASE}/register`)
      .send({ ...registerBody, branch: { ...branchBody, latitude: 91 } });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["branch.latitude"]);
    expect(registerRestaurant).not.toHaveBeenCalled();
  });

  it("returns 400 on branch.cityId when the service says the city is not available", async () => {
    const { app, registerRestaurant } = setup();
    registerRestaurant.mockRejectedValue(new BranchCityNotAvailableError());

    const res = await request(app).post(`${BASE}/register`).send(registerBody);

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: { code: "VALIDATION_ERROR", fields: { "branch.cityId": "City not found or not active" } },
    });
  });

  it.each([
    ["email", new EmailAlreadyExistsError(), "EMAIL_ALREADY_EXISTS", "Email address is already registered"],
    ["phone", new PhoneNumberInUseError(), "VALUE_ALREADY_IN_USE", "Phone number is already registered"],
  ])("returns 409 %s conflict with its own message", async (_name, error, code, message) => {
    const { app, registerRestaurant } = setup();
    registerRestaurant.mockRejectedValue(error);

    const res = await request(app).post(`${BASE}/register`).send(registerBody);

    expect(res.status).toBe(409);
    expect(res.body).toStrictEqual({ success: false, message, error: { code } });
  });

  it("returns 429 once the IP is over the register limit, counting malformed attempts too", async () => {
    const { app, registerRestaurant } = setup({ registerLimit: 2 });

    await request(app).post(`${BASE}/register`).send({});
    await request(app).post(`${BASE}/register`).send(registerBody);
    const res = await request(app).post(`${BASE}/register`).send(registerBody);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(registerRestaurant).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/v1/restaurants/auth/login", () => {
  it("returns 200 with the profile and access token, and the refresh token only in a cookie scoped to restaurant auth", async () => {
    const { app, loginRestaurant } = setup();

    const res = await request(app).post(`${BASE}/login`).send(loginBody);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Logged in successfully",
      data: { restaurant, accessToken: "access-token" },
    });
    expect(res.text).not.toContain("raw-refresh-token");
    expect(loginRestaurant).toHaveBeenCalledExactlyOnceWith(loginBody, { ipAddress: expect.any(String) });

    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=raw-refresh-token;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/v1/restaurants/auth;");
  });

  it("returns 400 VALIDATION_ERROR for an invalid email and does not call the service", async () => {
    const { app, loginRestaurant } = setup();

    const res = await request(app)
      .post(`${BASE}/login`)
      .send({ ...loginBody, email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["email"]);
    expect(loginRestaurant).not.toHaveBeenCalled();
  });

  it("returns 401 INVALID_CREDENTIALS and no cookie when the service rejects the credentials", async () => {
    const { app, loginRestaurant } = setup();
    loginRestaurant.mockRejectedValue(new InvalidCredentialsError());

    const res = await request(app).post(`${BASE}/login`).send(loginBody);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 403 with the account status code and no cookie for a suspended account", async () => {
    const { app, loginRestaurant } = setup();
    loginRestaurant.mockRejectedValue(new AccountNotActiveError("suspended"));

    const res = await request(app).post(`${BASE}/login`).send(loginBody);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 429 once the IP is over the login limit, and the register limit is counted apart", async () => {
    const { app, loginRestaurant, registerRestaurant } = setup({ loginLimit: 1, registerLimit: 1 });

    await request(app).post(`${BASE}/login`).send(loginBody);
    const res = await request(app).post(`${BASE}/login`).send(loginBody);
    const registerRes = await request(app).post(`${BASE}/register`).send(registerBody);

    expect(res.status).toBe(429);
    expect(loginRestaurant).toHaveBeenCalledTimes(1);
    expect(registerRes.status).toBe(201);
    expect(registerRestaurant).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/v1/restaurants/auth/refresh", () => {
  it("returns 200 with only the access token in the body, and the new refresh token in the scoped cookie", async () => {
    const { app, refreshRestaurant } = setup();

    const res = await request(app).post(`${BASE}/refresh`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: "new-access-token" },
    });
    expect(refreshRestaurant).toHaveBeenCalledExactlyOnceWith("raw-old-token", { ipAddress: expect.any(String) });
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=new-raw-refresh-token;/);
    expect(cookie).toContain("Path=/api/v1/restaurants/auth;");
  });

  it("passes undefined when there is no cookie, and answers its 401 without a cookie", async () => {
    const { app, refreshRestaurant } = setup();
    refreshRestaurant.mockRejectedValueOnce(new InvalidRefreshTokenError("missing"));

    const res = await request(app).post(`${BASE}/refresh`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    expect(refreshRestaurant.mock.calls[0]?.[0]).toBeUndefined();
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("answers 403 FORBIDDEN without a cookie when the token belongs to another role", async () => {
    const { app, refreshRestaurant } = setup();
    refreshRestaurant.mockRejectedValueOnce(new NotARestaurantError());

    const res = await request(app).post(`${BASE}/refresh`).set("Cookie", "refreshToken=driver-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("POST /api/v1/restaurants/auth/logout", () => {
  it("needs no Authorization header, revokes the cookie's token and clears the scoped cookie", async () => {
    const { app, logoutRestaurant } = setup();

    const res = await request(app).post(`${BASE}/logout`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Logged out successfully", data: null });
    expect(logoutRestaurant).toHaveBeenCalledExactlyOnceWith("raw-old-token");
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/restaurants/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
    ]);
  });

  it("answers 200 and clears the cookie without a cookie", async () => {
    const { app, logoutRestaurant } = setup();

    const res = await request(app).post(`${BASE}/logout`);

    expect(res.status).toBe(200);
    expect(logoutRestaurant).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^refreshToken=;/);
  });

  it("answers 500 and keeps the cookie when the service fails, so a retry can finish the logout", async () => {
    const { app, logoutRestaurant } = setup();
    logoutRestaurant.mockRejectedValueOnce(new Error("database down"));

    const res = await request(app).post(`${BASE}/logout`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(500);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
