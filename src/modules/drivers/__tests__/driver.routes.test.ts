import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import type { AccountsService, PasswordChange } from "../../auth/accounts.service.js";
import { InvalidCurrentPasswordError, PhoneNumberInUseError } from "../../auth/auth.errors.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { DriverProfileController } from "../controllers/driver.controller.js";
import { DriverBusyError, DriverNotFoundError, WorkingCityNotAvailableError } from "../drivers.errors.js";
import type { DriversService } from "../drivers.service.js";
import type { DriverProfileResponse } from "../drivers.types.js";
import type { UpdateDriverProfileInput } from "../drivers.validation.js";
import { buildDriverRouter } from "../routes/driver.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";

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

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.driver },
  updateProfileLimiter = passThrough,
  changePasswordLimiter = passThrough,
}: {
  caller?: AuthContext;
  updateProfileLimiter?: RequestHandler;
  changePasswordLimiter?: RequestHandler;
} = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const getProfile = vi.fn(async (_userId: string): Promise<DriverProfileResponse> => driver);
  const updateProfile = vi.fn(
    async (_userId: string, _input: UpdateDriverProfileInput): Promise<DriverProfileResponse> => driver,
  );
  const changePassword = vi.fn(async (_userId: string, _change: PasswordChange): Promise<void> => undefined);
  const controller = new DriverProfileController(
    { getProfile, updateProfile } as unknown as DriversService,
    { changePassword } as unknown as AccountsService,
    { secure: false, path: "/api/v1/auth" },
  );
  const app = express();
  app.use(express.json());
  app.use(
    "/driver",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.driver),
    buildDriverRouter(controller, updateProfileLimiter, changePasswordLimiter),
  );
  app.use(errorHandler);
  return { app, authenticate, getProfile, updateProfile, changePassword };
};

const asCustomer = { userId: USER_ID, role: ROLE_NAMES.customer };

describe("GET /driver/profile", () => {
  it("answers 200 with the caller's profile, status included", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get("/driver/profile").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Driver profile retrieved successfully",
      data: { driver },
    });
    expect(getProfile).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and never reads the profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get("/driver/profile");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 403 for a customer token and never reads the profile", async () => {
    const { app, getProfile } = setup({ caller: asCustomer });

    const res = await request(app).get("/driver/profile").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 404 DRIVER_NOT_FOUND when the caller has no driver profile", async () => {
    const { app, getProfile } = setup();
    getProfile.mockRejectedValueOnce(new DriverNotFoundError());

    const res = await request(app).get("/driver/profile").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Driver profile not found",
      error: { code: "DRIVER_NOT_FOUND" },
    });
  });
});

describe("PATCH /driver/profile", () => {
  it("answers 200 with the updated profile and passes only the parsed fields", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: " Omar ", status: "active", rating: 5 });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Driver profile updated successfully",
      data: { driver },
    });
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith(USER_ID, { firstName: "Omar" });
  });

  it("answers 400 for a body with only fields a driver can't change, and never updates", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ status: "active", availabilityStatus: "available", totalDeliveries: 100 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 400 on currentPassword when the phone is sent without it", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ phoneNumber: "+201009876543" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["currentPassword"]);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const noToken = setup();
    const customer = setup({ caller: asCustomer });

    const unauthenticated = await request(noToken.app).patch("/driver/profile").send({ firstName: "Omar" });
    const forbidden = await request(customer.app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "Omar" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(noToken.updateProfile).not.toHaveBeenCalled();
    expect(customer.updateProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong current password", new InvalidCurrentPasswordError(), 400, "INVALID_CURRENT_PASSWORD"],
    ["inactive city", new WorkingCityNotAvailableError(), 400, "VALIDATION_ERROR"],
    ["profile missing", new DriverNotFoundError(), 404, "DRIVER_NOT_FOUND"],
    ["phone taken", new PhoneNumberInUseError(), 409, "VALUE_ALREADY_IN_USE"],
    ["busy driver changing city", new DriverBusyError(), 409, "DRIVER_BUSY"],
  ])("answers the service's %s error", async (_name, error, status, code) => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(error);

    const res = await request(app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "Omar" });

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 429 once the caller is over the update limit", async () => {
    const { app, updateProfile } = setup({
      updateProfileLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }),
    });

    await request(app).patch("/driver/profile").set("Authorization", "Bearer access-token").send({ firstName: "A" });
    const res = await request(app)
      .patch("/driver/profile")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "B" });

    expect(res.status).toBe(429);
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });
});

describe("POST /driver/profile/change-password", () => {
  const change = {
    currentPassword: "StrongPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmPassword: "NewStrongPassword123!",
  };

  it("answers 200 with null data and clears the refresh cookie", async () => {
    const { app, changePassword } = setup();

    const res = await request(app)
      .post("/driver/profile/change-password")
      .set("Authorization", "Bearer access-token")
      .send(change);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Password changed successfully", data: null });
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
    ]);
    expect(changePassword).toHaveBeenCalledExactlyOnceWith(USER_ID, change);
  });

  it("answers 400 when the confirmation doesn't match, and never changes the password", async () => {
    const { app, changePassword } = setup();

    const res = await request(app)
      .post("/driver/profile/change-password")
      .set("Authorization", "Bearer access-token")
      .send({ ...change, confirmPassword: "Different123!" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["confirmPassword"]);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("answers 400 INVALID_CURRENT_PASSWORD and keeps the cookie", async () => {
    const { app, changePassword } = setup();
    changePassword.mockRejectedValueOnce(new InvalidCurrentPasswordError());

    const res = await request(app)
      .post("/driver/profile/change-password")
      .set("Authorization", "Bearer access-token")
      .send({ ...change, currentPassword: "wrong" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("answers 403 for a customer token and never changes the password", async () => {
    const { app, changePassword } = setup({ caller: asCustomer });

    const res = await request(app)
      .post("/driver/profile/change-password")
      .set("Authorization", "Bearer access-token")
      .send(change);

    expect(res.status).toBe(403);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("answers 429 once the caller is over the change-password limit", async () => {
    const { app, changePassword } = setup({
      changePasswordLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }),
    });

    await request(app).post("/driver/profile/change-password").set("Authorization", "Bearer t").send(change);
    const res = await request(app)
      .post("/driver/profile/change-password")
      .set("Authorization", "Bearer t")
      .send(change);

    expect(res.status).toBe(429);
    expect(changePassword).toHaveBeenCalledTimes(1);
  });
});
