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
import { RestaurantProfileController } from "../controllers/restaurant.controller.js";
import { RestaurantNotFoundError } from "../restaurants.errors.js";
import type { RestaurantsService } from "../restaurants.service.js";
import type { RestaurantProfileResponse } from "../restaurants.types.js";
import type { UpdateRestaurantProfileInput } from "../restaurants.validation.js";
import { buildRestaurantRouter } from "../routes/restaurant.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const BASE = "/restaurants/me";

const restaurant: RestaurantProfileResponse = {
  id: "restaurant-1",
  name: "Nile Grill House",
  description: null,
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
  branches: [],
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: null,
};

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.restaurant },
  updateProfileLimiter = passThrough,
  changePasswordLimiter = passThrough,
}: {
  caller?: AuthContext;
  updateProfileLimiter?: RequestHandler;
  changePasswordLimiter?: RequestHandler;
} = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const getProfile = vi.fn(async (_userId: string): Promise<RestaurantProfileResponse> => restaurant);
  const updateProfile = vi.fn(
    async (_userId: string, _input: UpdateRestaurantProfileInput): Promise<RestaurantProfileResponse> => restaurant,
  );
  const changePassword = vi.fn(async (_userId: string, _change: PasswordChange): Promise<void> => undefined);
  const controller = new RestaurantProfileController(
    { getProfile, updateProfile } as unknown as RestaurantsService,
    { changePassword } as unknown as AccountsService,
    { secure: false, path: "/api/v1/restaurants/auth" },
  );
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildRestaurantRouter(controller, updateProfileLimiter, changePasswordLimiter),
  );
  app.use(errorHandler);
  return { app, getProfile, updateProfile, changePassword };
};

const asDriver = { userId: USER_ID, role: ROLE_NAMES.driver };

describe("GET /restaurants/me", () => {
  it("answers 200 with the caller's profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant profile retrieved successfully",
      data: { restaurant },
    });
    expect(getProfile).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and never reads the profile", async () => {
    const { app, getProfile } = setup();

    const res = await request(app).get(BASE);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 403 for a driver token and never reads the profile", async () => {
    const { app, getProfile } = setup({ caller: asDriver });

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("answers 404 RESTAURANT_NOT_FOUND when the caller has no restaurant profile", async () => {
    const { app, getProfile } = setup();
    getProfile.mockRejectedValueOnce(new RestaurantNotFoundError());

    const res = await request(app).get(BASE).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Restaurant profile not found",
      error: { code: "RESTAURANT_NOT_FOUND" },
    });
  });
});

describe("PATCH /restaurants/me", () => {
  it("answers 200 with the updated profile and passes only the parsed fields", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ name: " Nile Grill ", deliveryFee: 25, status: "approved", ratingAverage: 5 });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant profile updated successfully",
      data: { restaurant },
    });
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith(USER_ID, { name: "Nile Grill", deliveryFee: 25 });
  });

  it("answers 400 for a body with only fields a restaurant can't change, and never updates", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ status: "approved", ratingAverage: 5, ratingCount: 100 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 400 on currentPassword when the email is sent without it", async () => {
    const { app, updateProfile } = setup();

    const res = await request(app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ email: "new@nilegrill.example.com" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["currentPassword"]);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a driver, and never updates", async () => {
    const noToken = setup();
    const driver = setup({ caller: asDriver });

    const unauthenticated = await request(noToken.app).patch(BASE).send({ name: "Grill" });
    const forbidden = await request(driver.app)
      .patch(BASE)
      .set("Authorization", "Bearer access-token")
      .send({ name: "Grill" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(noToken.updateProfile).not.toHaveBeenCalled();
    expect(driver.updateProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong current password", new InvalidCurrentPasswordError(), 400, "INVALID_CURRENT_PASSWORD"],
    ["profile missing", new RestaurantNotFoundError(), 404, "RESTAURANT_NOT_FOUND"],
    ["email taken", new EmailAlreadyExistsError(), 409, "EMAIL_ALREADY_EXISTS"],
    ["phone taken", new PhoneNumberInUseError(), 409, "VALUE_ALREADY_IN_USE"],
  ])("answers the service's %s error", async (_name, error, status, code) => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(error);

    const res = await request(app).patch(BASE).set("Authorization", "Bearer access-token").send({ name: "Grill" });

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 429 once the caller is over the update limit", async () => {
    const { app, updateProfile } = setup({
      updateProfileLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }),
    });

    await request(app).patch(BASE).set("Authorization", "Bearer access-token").send({ name: "A" });
    const res = await request(app).patch(BASE).set("Authorization", "Bearer access-token").send({ name: "B" });

    expect(res.status).toBe(429);
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });
});

describe("POST /restaurants/me/change-password", () => {
  const change = {
    currentPassword: "StrongPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmPassword: "NewStrongPassword123!",
  };

  it("answers 200 with null data and clears the restaurant refresh cookie on its own path", async () => {
    const { app, changePassword } = setup();

    const res = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", "Bearer access-token")
      .send(change);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Password changed successfully", data: null });
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/restaurants/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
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

  it("answers 403 for a driver token and never changes the password", async () => {
    const { app, changePassword } = setup({ caller: asDriver });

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
