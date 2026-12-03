import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import {
  EmailAlreadyExistsError,
  InvalidCurrentPasswordError,
} from "../../auth/auth.errors.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { CustomerProfileController } from "../controllers/customer.controller.js";
import { CustomerNotFoundError } from "../customers.errors.js";
import type { CustomersService } from "../customers.service.js";
import type { CustomerProfileResponse } from "../customers.types.js";
import type { UpdateCustomerProfileInput } from "../customers.validation.js";
import { buildCustomerRouter } from "../routes/customer.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";

const profile: CustomerProfileResponse = {
  id: "7d8c5e9a-8b2f-4c1a-9d72-123456789abc",
  email: "john@example.com",
  firstName: "John",
  lastName: "Doe",
  phoneNumber: "+201234567890",
  profileImageUrl: null,
  dateOfBirth: "1995-06-15",
  gender: "male",
  emailVerified: true,
  createdAt: "2024-01-15T10:30:00.000Z",
};

const OTHER_USER_ID = "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e";

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = (
  caller: AuthContext = { userId: USER_ID, role: ROLE_NAMES.customer },
  updateProfileLimiter: RequestHandler = passThrough,
) => {
  const getProfile = vi.fn(async (_userId: string): Promise<CustomerProfileResponse> => profile);
  const authenticate = vi.fn(
    async (accessToken: string): Promise<AuthContext> =>
      accessToken === "other-customer-token" ? { userId: OTHER_USER_ID, role: ROLE_NAMES.customer } : caller,
  );
  const updateProfile = vi.fn(
    async (_userId: string, _input: UpdateCustomerProfileInput): Promise<CustomerProfileResponse> => profile,
  );
  const controller = new CustomerProfileController({ getProfile, updateProfile } as unknown as CustomersService);
  const app = express();
  app.use(express.json());
  app.use(
    "/customers",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.customer),
    buildCustomerRouter(controller, updateProfileLimiter),
  );
  app.use(errorHandler);
  return { app, getProfile, updateProfile, authenticate };
};

describe("GET /customers/me", () => {
  it("answers 200 with the caller's profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get("/customers/me").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Customer profile retrieved successfully",
      data: { customer: profile },
    });
    expect(getProfile).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and never reads the profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get("/customers/me");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 403 for a non-customer token and never reads the profile", async () => {
    const { app, getProfile } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).get("/customers/me").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 404 when the caller has no customer profile", async () => {
    const { app, getProfile } = setup();
    getProfile.mockRejectedValueOnce(new CustomerNotFoundError());

    const res = await request(app).get("/customers/me").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Customer profile not found",
      error: { code: "CUSTOMER_NOT_FOUND" },
    });
  });
});

describe("PATCH /customers/me", () => {
  it("answers 200 with the updated profile", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "John" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Customer profile updated successfully",
      data: { customer: profile },
    });
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith(USER_ID, { firstName: "John" });
  });

  it("answers 400 for an empty body and never updates the profile", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app).patch("/customers/me").set("Authorization", "Bearer access-token").send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and never updates the profile", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app).patch("/customers/me").send({ firstName: "John" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 403 for a non-customer token and never updates the profile", async () => {
    const { app, updateProfile } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "John" });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 400 on the currentPassword field when the email is sent without it", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ email: "ann@example.com" });

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: {
        code: "VALIDATION_ERROR",
        fields: { currentPassword: "Current password is required to change the email or phone number" },
      },
    });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 401 INVALID_CURRENT_PASSWORD when the current password is wrong", async () => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(new InvalidCurrentPasswordError());

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ email: "ann@example.com", currentPassword: "wrong" });

    expect(res.status).toBe(401);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Current password is incorrect",
      error: { code: "INVALID_CURRENT_PASSWORD" },
    });
  });

  it("answers 404 when the caller has no customer profile", async () => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(new CustomerNotFoundError());

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ firstName: "John" });

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Customer profile not found",
      error: { code: "CUSTOMER_NOT_FOUND" },
    });
  });

  it("answers 409 EMAIL_ALREADY_EXISTS when the new email belongs to another user", async () => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(new EmailAlreadyExistsError());

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ email: "taken@example.com", currentPassword: "StrongPassword123!" });

    expect(res.status).toBe(409);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Email address is already registered",
      error: { code: "EMAIL_ALREADY_EXISTS" },
    });
  });

  it("answers 429 once a customer passes the limit, and still serves another customer", async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, limit: 1, keyOf: (req) => req.auth?.userId ?? "none" });
    const { app, updateProfile } = setup(undefined, limiter);
    const send = (token: string) =>
      request(app).patch("/customers/me").set("Authorization", `Bearer ${token}`).send({ firstName: "John" });

    await send("access-token");
    const limited = await send("access-token");
    const other = await send("other-customer-token");

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(other.status).toBe(200);
    expect(updateProfile).toHaveBeenCalledTimes(2);
  });
});
