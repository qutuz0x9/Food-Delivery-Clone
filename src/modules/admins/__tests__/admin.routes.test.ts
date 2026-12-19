import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import type { AccountsService, PasswordChange } from "../../auth/accounts.service.js";
import {
  EmailAlreadyExistsError,
  InvalidCurrentPasswordError,
  PhoneNumberInUseError,
} from "../../auth/auth.errors.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { AdminNotFoundError } from "../admins.errors.js";
import type { AdminsService } from "../admins.service.js";
import type { AdminProfileResponse } from "../admins.types.js";
import type { UpdateAdminProfileInput } from "../admins.validation.js";
import { AdminProfileController } from "../controllers/admin.controller.js";
import { buildAdminRouter } from "../routes/admin.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const BASE = "/admin/me";

const admin: AdminProfileResponse = {
  id: "admin-1",
  firstName: "Nour",
  lastName: "Adel",
  email: "nour.adel@example.com",
  phoneNumber: "+201000000001",
  profileImageUrl: null,
  createdAt: "2026-08-21T10:00:00.000Z",
  updatedAt: null,
};

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.admin },
  updateProfileLimiter = passThrough,
  changePasswordLimiter = passThrough,
}: {
  caller?: AuthContext;
  updateProfileLimiter?: RequestHandler;
  changePasswordLimiter?: RequestHandler;
} = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const getProfile = vi.fn(async (_userId: string): Promise<AdminProfileResponse> => admin);
  const updateProfile = vi.fn(
    async (_userId: string, _input: UpdateAdminProfileInput): Promise<AdminProfileResponse> => admin,
  );
  const changePassword = vi.fn(async (_userId: string, _change: PasswordChange): Promise<void> => undefined);
  const controller = new AdminProfileController(
    { getProfile, updateProfile } as unknown as AdminsService,
    { changePassword } as unknown as AccountsService,
    { secure: false, path: "/api/v1/auth" },
  );
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.admin),
    buildAdminRouter(controller, updateProfileLimiter, changePasswordLimiter),
  );
  app.use(errorHandler);
  return { app, getProfile, updateProfile, changePassword };
};

const asCustomer = { userId: USER_ID, role: ROLE_NAMES.customer };

describe("GET /admin/me", () => {
  it("answers 200 with the caller's profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Profile retrieved successfully", data: { admin } });
    expect(getProfile).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and never reads the profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get(BASE);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 403 for a customer token and never reads the profile", async () => {
    const { app, getProfile } = setup({ caller: asCustomer });

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 404 ADMIN_NOT_FOUND when the caller has no admin profile", async () => {
    const { app, getProfile } = setup();
    getProfile.mockRejectedValueOnce(new AdminNotFoundError());

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ADMIN_NOT_FOUND");
  });
});

describe("PATCH /admin/me", () => {
  it("answers 200 with the updated profile and passes only the parsed fields", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ firstName: " Noura ", userId: "someone-else", phoneNumber: "+201009876543", currentPassword: "Secret1!" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Profile updated successfully", data: { admin } });
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith(USER_ID, {
      firstName: "Noura",
      phoneNumber: "+201009876543",
      currentPassword: "Secret1!",
    });
  });

  it("answers 400 for an empty body and never updates", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app).patch(BASE).set("Authorization", "Bearer access-token").send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 400 on currentPassword when the email is sent without it", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ email: "new@example.com" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["currentPassword"]);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 400 INVALID_CURRENT_PASSWORD when the service rejects the current password", async () => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(new InvalidCurrentPasswordError());

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ email: "new@example.com", currentPassword: "wrong" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
  });

  it.each([
    ["email", new EmailAlreadyExistsError(), "EMAIL_ALREADY_EXISTS"],
    ["phone", new PhoneNumberInUseError(), "VALUE_ALREADY_IN_USE"],
  ])("answers 409 when the %s belongs to another user", async (_name, error, code) => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(error);

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ email: "taken@example.com", phoneNumber: "+201009876543", currentPassword: "Secret1!" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const asGuest = setup();
    const asOther = setup({ caller: asCustomer });

    const unauthenticated = await request(asGuest.app).patch(BASE).send({ firstName: "Noura" });
    const forbidden = await request(asOther.app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "Noura" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.updateProfile).not.toHaveBeenCalled();
    expect(asOther.updateProfile).not.toHaveBeenCalled();
  });

  it("answers 429 once the caller is over the update limit", async () => {
    const { app, updateProfile } = setup({
      updateProfileLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }),
    });

    await request(app).patch(BASE).set("Authorization", "Bearer t").send({ firstName: "Noura" });
    const res = await request(app).patch(BASE).set("Authorization", "Bearer t").send({ firstName: "Noura" });

    expect(res.status).toBe(429);
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });
});

describe("POST /admin/me/change-password", () => {
  const change = {
    currentPassword: "StrongPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmPassword: "NewStrongPassword123!",
  };

  it("answers 200 with null data and clears the refresh cookie on the auth path", async () => {
    const { app, changePassword } = setup();

    const res = await request(app)
      .post(`${BASE}/change-password`)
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
      .post(`${BASE}/change-password`)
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
      .post(`${BASE}/change-password`)
      .set("Authorization", "Bearer access-token")
      .send({ ...change, currentPassword: "wrong" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("answers 403 for a customer token and never changes the password", async () => {
    const { app, changePassword } = setup({ caller: asCustomer });

    const res = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", "Bearer access-token")
      .send(change);

    expect(res.status).toBe(403);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("answers 429 once the caller is over the change-password limit", async () => {
    const { app, changePassword } = setup({
      changePasswordLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }),
    });

    await request(app).post(`${BASE}/change-password`).set("Authorization", "Bearer t").send(change);
    const res = await request(app).post(`${BASE}/change-password`).set("Authorization", "Bearer t").send(change);

    expect(res.status).toBe(429);
    expect(changePassword).toHaveBeenCalledTimes(1);
  });
});
