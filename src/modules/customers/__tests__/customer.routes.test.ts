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
import type { AccountsService, PasswordChange } from "../../auth/accounts.service.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { CustomerProfileController } from "../controllers/customer.controller.js";
import { DeliveryAddressController } from "../controllers/delivery-address.controller.js";
import {
  CustomerNotFoundError,
  DeliveryAddressLimitError,
  DeliveryAddressNotFoundError,
  DeliveryCityNotAvailableError,
} from "../customers.errors.js";
import type { CustomersService } from "../customers.service.js";
import type { CustomerProfileResponse } from "../customers.types.js";
import type { UpdateCustomerProfileInput } from "../customers.validation.js";
import type { DeliveryAddressesService } from "../delivery-addresses.service.js";
import type { DeliveryAddressResponse } from "../delivery-addresses.types.js";
import type { CreateDeliveryAddressInput, UpdateDeliveryAddressInput } from "../delivery-addresses.validation.js";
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

const ADDRESS_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const address: DeliveryAddressResponse = {
  id: ADDRESS_ID,
  label: "Home",
  recipientName: "John Doe",
  phoneNumber: "+201234567890",
  streetAddress: "12 Nile Corniche St, Apt 5",
  city: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
  state: "Cairo Governorate",
  postalCode: "11511",
  latitude: 30.0444,
  longitude: 31.2357,
  isDefault: true,
  createdAt: "2024-01-15T10:30:00.000Z",
  updatedAt: null,
};

const OTHER_USER_ID = "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e";

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = (
  caller: AuthContext = { userId: USER_ID, role: ROLE_NAMES.customer },
  updateProfileLimiter: RequestHandler = passThrough,
  writeAddressLimiter: RequestHandler = passThrough,
  changePasswordLimiter: RequestHandler = passThrough,
) => {
  const getProfile = vi.fn(async (_userId: string): Promise<CustomerProfileResponse> => profile);
  const authenticate = vi.fn(
    async (accessToken: string): Promise<AuthContext> =>
      accessToken === "other-customer-token" ? { userId: OTHER_USER_ID, role: ROLE_NAMES.customer } : caller,
  );
  const updateProfile = vi.fn(
    async (_userId: string, _input: UpdateCustomerProfileInput): Promise<CustomerProfileResponse> => profile,
  );
  const changePassword = vi.fn(async (_userId: string, _change: PasswordChange): Promise<void> => undefined);
  const controller = new CustomerProfileController(
    { getProfile, updateProfile } as unknown as CustomersService,
    { changePassword } as unknown as AccountsService,
    { secure: false, path: "/api/v1/auth" },
  );
  const getOne = vi.fn(async (_userId: string, _addressId: string): Promise<DeliveryAddressResponse> => address);
  const updateOne = vi.fn(
    async (_userId: string, _addressId: string, _input: UpdateDeliveryAddressInput): Promise<DeliveryAddressResponse> =>
      address,
  );
  const deleteOne = vi.fn(async (_userId: string, _addressId: string): Promise<void> => undefined);
  const list = vi.fn(async (_userId: string): Promise<DeliveryAddressResponse[]> => [address]);
  const createOne = vi.fn(
    async (_userId: string, _input: CreateDeliveryAddressInput): Promise<DeliveryAddressResponse> => address,
  );
  const addressController = new DeliveryAddressController({
    list,
    createOne,
    getOne,
    updateOne,
    deleteOne,
  } as unknown as DeliveryAddressesService);
  const app = express();
  app.use(express.json());
  app.use(
    "/customers",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.customer),
    buildCustomerRouter(controller, updateProfileLimiter, addressController, writeAddressLimiter, changePasswordLimiter),
  );
  app.use(errorHandler);
  return { app, getProfile, updateProfile, changePassword, authenticate, list, createOne, getOne, updateOne, deleteOne };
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

  it("answers 400 INVALID_CURRENT_PASSWORD when the current password is wrong", async () => {
    const { app, updateProfile } = setup();
    updateProfile.mockRejectedValueOnce(new InvalidCurrentPasswordError());

    const res = await request(app)
      .patch("/customers/me")
      .set("Authorization", "Bearer access-token")
      .send({ email: "ann@example.com", currentPassword: "wrong" });

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Current password is incorrect",
      error: { code: "INVALID_CURRENT_PASSWORD", fields: { currentPassword: "Current password is incorrect" } },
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

describe("POST /customers/me/change-password", () => {
  const change = {
    currentPassword: "StrongPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmPassword: "NewStrongPassword123!",
  };

  it("answers 200 with null data and clears the refresh cookie", async () => {
    const { app, changePassword } = setup();

    const res = await request(app)
      .post("/customers/me/change-password")
      .set("Authorization", "Bearer access-token")
      .send(change);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Password changed successfully", data: null });
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
    ]);
    expect(changePassword).toHaveBeenCalledExactlyOnceWith(USER_ID, change);
  });

  it("answers 400 INVALID_CURRENT_PASSWORD on the currentPassword field and keeps the cookie", async () => {
    const { app, changePassword } = setup();
    changePassword.mockRejectedValueOnce(new InvalidCurrentPasswordError());

    const res = await request(app)
      .post("/customers/me/change-password")
      .set("Authorization", "Bearer access-token")
      .send({ ...change, currentPassword: "wrong" });

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Current password is incorrect",
      error: { code: "INVALID_CURRENT_PASSWORD", fields: { currentPassword: "Current password is incorrect" } },
    });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

const ADDRESS_URL = `/customers/me/addresses/${ADDRESS_ID}`;

describe("GET /customers/me/addresses/:addressId", () => {
  it("answers 200 with the caller's address", async () => {
    const { app, getOne } = setup();

    const res = await request(app).get(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Delivery address retrieved successfully",
      data: { address },
    });
    expect(getOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ADDRESS_ID);
  });

  it("answers 401 without a token and never reads the address", async () => {
    const { app, getOne } = setup();

    const res = await request(app).get(ADDRESS_URL);

    expect(res.status).toBe(401);
    expect(getOne).not.toHaveBeenCalled();
  });

  it("answers 403 for a non-customer token and never reads the address", async () => {
    const { app, getOne } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).get(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getOne).not.toHaveBeenCalled();
  });

  it("answers 400 on addressId when it is not a UUID and never reads the address", async () => {
    const { app, getOne } = setup();

    const res = await request(app).get("/customers/me/addresses/123").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: { code: "VALIDATION_ERROR", fields: { addressId: "Address id must be a valid UUID" } },
    });
    expect(getOne).not.toHaveBeenCalled();
  });

  it("answers 404 when the address is missing or another customer's", async () => {
    const { app, getOne } = setup();
    getOne.mockRejectedValueOnce(new DeliveryAddressNotFoundError());

    const res = await request(app).get(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Delivery address not found",
      error: { code: "DELIVERY_ADDRESS_NOT_FOUND" },
    });
  });
});

describe("PATCH /customers/me/addresses/:addressId", () => {
  it("answers 200 with the updated address and passes only the parsed fields", async () => {
    const { app, updateOne } = setup();

    const res = await request(app)
      .patch(ADDRESS_URL)
      .set("Authorization", "Bearer access-token")
      .send({ label: " Home ", isDefault: true, customerId: "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Delivery address updated successfully",
      data: { address },
    });
    expect(updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ADDRESS_ID, { label: "Home", isDefault: true });
  });

  it("answers 400 for an empty body and never updates the address", async () => {
    const { app, updateOne } = setup();

    const res = await request(app).patch(ADDRESS_URL).set("Authorization", "Bearer access-token").send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("answers 400 on addressId when it is not a UUID and never updates the address", async () => {
    const { app, updateOne } = setup();

    const res = await request(app)
      .patch("/customers/me/addresses/not-a-uuid")
      .set("Authorization", "Bearer access-token")
      .send({ label: "Home" });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ addressId: "Address id must be a valid UUID" });
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("answers 400 on cityId when the city is unknown or inactive", async () => {
    const { app, updateOne } = setup();
    updateOne.mockRejectedValueOnce(new DeliveryCityNotAvailableError());

    const res = await request(app)
      .patch(ADDRESS_URL)
      .set("Authorization", "Bearer access-token")
      .send({ cityId: "8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f" });

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: { code: "VALIDATION_ERROR", fields: { cityId: "City not found or not active" } },
    });
  });

  it("answers 404 when the address is missing or another customer's", async () => {
    const { app, updateOne } = setup();
    updateOne.mockRejectedValueOnce(new DeliveryAddressNotFoundError());

    const res = await request(app).patch(ADDRESS_URL).set("Authorization", "Bearer access-token").send({ label: "x" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("DELIVERY_ADDRESS_NOT_FOUND");
  });

  it("answers 403 for a non-customer token and never updates the address", async () => {
    const { app, updateOne } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).patch(ADDRESS_URL).set("Authorization", "Bearer access-token").send({ label: "x" });

    expect(res.status).toBe(403);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and never updates the address", async () => {
    const { app, updateOne } = setup();

    const res = await request(app).patch(ADDRESS_URL).send({ label: "x" });

    expect(res.status).toBe(401);
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe("DELETE /customers/me/addresses/:addressId", () => {
  it("answers 200 with null data", async () => {
    const { app, deleteOne } = setup();

    const res = await request(app).delete(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Delivery address deleted successfully", data: null });
    expect(deleteOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ADDRESS_ID);
  });

  it("answers 400 on addressId when it is not a UUID and never deletes", async () => {
    const { app, deleteOne } = setup();

    const res = await request(app).delete("/customers/me/addresses/123").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ addressId: "Address id must be a valid UUID" });
    expect(deleteOne).not.toHaveBeenCalled();
  });

  it("answers 404 when the address is missing or another customer's", async () => {
    const { app, deleteOne } = setup();
    deleteOne.mockRejectedValueOnce(new DeliveryAddressNotFoundError());

    const res = await request(app).delete(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("DELIVERY_ADDRESS_NOT_FOUND");
  });

  it("answers 403 for a non-customer token and never deletes", async () => {
    const { app, deleteOne } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).delete(ADDRESS_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(deleteOne).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and never deletes", async () => {
    const { app, deleteOne } = setup();

    const res = await request(app).delete(ADDRESS_URL);

    expect(res.status).toBe(401);
    expect(deleteOne).not.toHaveBeenCalled();
  });
});

const ADDRESSES_URL = "/customers/me/addresses";

const newAddress = {
  label: "Home",
  recipientName: "John Doe",
  phoneNumber: "+201234567890",
  streetAddress: "12 Nile Corniche St, Apt 5",
  cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  latitude: 30.0444,
  longitude: 31.2357,
};

describe("GET /customers/me/addresses", () => {
  it("answers 200 with the caller's addresses", async () => {
    const { app, list } = setup();

    const res = await request(app).get(ADDRESSES_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Delivery addresses retrieved successfully",
      data: { addresses: [address] },
    });
    expect(list).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 200 with an empty list when the caller has no addresses", async () => {
    const { app, list } = setup();
    list.mockResolvedValueOnce([]);

    const res = await request(app).get(ADDRESSES_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body.data).toStrictEqual({ addresses: [] });
  });

  it("answers 401 without a token and never reads the addresses", async () => {
    const { app, list } = setup();

    const res = await request(app).get(ADDRESSES_URL);

    expect(res.status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });

  it("answers 403 for a non-customer token and never reads the addresses", async () => {
    const { app, list } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).get(ADDRESSES_URL).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("POST /customers/me/addresses", () => {
  it("answers 201 with the created address and passes the parsed body with its defaults", async () => {
    const { app, createOne } = setup();

    const res = await request(app)
      .post(ADDRESSES_URL)
      .set("Authorization", "Bearer access-token")
      .send({ ...newAddress, customerId: "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Delivery address added successfully",
      data: { address },
    });
    expect(createOne.mock.calls).toStrictEqual([
      [USER_ID, { ...newAddress, state: null, postalCode: null, isDefault: false }],
    ]);
  });

  it("answers 400 for an empty body and never creates an address", async () => {
    const { app, createOne } = setup();

    const res = await request(app).post(ADDRESSES_URL).set("Authorization", "Bearer access-token").send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(createOne).not.toHaveBeenCalled();
  });

  it("answers 400 on cityId when the city is unknown or inactive", async () => {
    const { app, createOne } = setup();
    createOne.mockRejectedValueOnce(new DeliveryCityNotAvailableError());

    const res = await request(app).post(ADDRESSES_URL).set("Authorization", "Bearer access-token").send(newAddress);

    expect(res.status).toBe(400);
    expect(res.body.error).toStrictEqual({
      code: "VALIDATION_ERROR",
      fields: { cityId: "City not found or not active" },
    });
  });

  it("answers 404 when the caller has no customer profile", async () => {
    const { app, createOne } = setup();
    createOne.mockRejectedValueOnce(new CustomerNotFoundError());

    const res = await request(app).post(ADDRESSES_URL).set("Authorization", "Bearer access-token").send(newAddress);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });

  it("answers 409 when the caller already has five addresses", async () => {
    const { app, createOne } = setup();
    createOne.mockRejectedValueOnce(new DeliveryAddressLimitError(5));

    const res = await request(app).post(ADDRESSES_URL).set("Authorization", "Bearer access-token").send(newAddress);

    expect(res.status).toBe(409);
    expect(res.body).toStrictEqual({
      success: false,
      message: "You can save at most 5 delivery addresses",
      error: { code: "DELIVERY_ADDRESS_LIMIT_REACHED" },
    });
  });

  it("answers 401 without a token and never creates an address", async () => {
    const { app, createOne } = setup();

    const res = await request(app).post(ADDRESSES_URL).send(newAddress);

    expect(res.status).toBe(401);
    expect(createOne).not.toHaveBeenCalled();
  });

  it("answers 403 for a non-customer token and never creates an address", async () => {
    const { app, createOne } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).post(ADDRESSES_URL).set("Authorization", "Bearer access-token").send(newAddress);

    expect(res.status).toBe(403);
    expect(createOne).not.toHaveBeenCalled();
  });
});

describe("address write limit", () => {
  it("counts creates and updates together and answers 429 past the limit, per customer", async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, limit: 2, keyOf: (req) => req.auth?.userId ?? "none" });
    const { app, createOne, updateOne } = setup(undefined, undefined, limiter);
    const create = (token: string) =>
      request(app).post(ADDRESSES_URL).set("Authorization", `Bearer ${token}`).send(newAddress);
    const update = (token: string) =>
      request(app).patch(ADDRESS_URL).set("Authorization", `Bearer ${token}`).send({ label: "Home" });

    const allowed = [await create("access-token"), await update("access-token")];
    const limited = [await create("access-token"), await update("access-token")];
    const other = await create("other-customer-token");

    expect(allowed.map((res) => res.status)).toStrictEqual([201, 200]);
    expect(limited.map((res) => [res.status, res.body.error.code])).toStrictEqual([
      [429, "TOO_MANY_REQUESTS"],
      [429, "TOO_MANY_REQUESTS"],
    ]);
    expect(other.status).toBe(201);
    expect(createOne).toHaveBeenCalledTimes(2);
    expect(updateOne).toHaveBeenCalledOnce();
  });

  it("never limits reading or deleting addresses", async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, limit: 1, keyOf: (req) => req.auth?.userId ?? "none" });
    const { app } = setup(undefined, undefined, limiter);
    const auth = { Authorization: "Bearer access-token" };
    await request(app).post(ADDRESSES_URL).set(auth).send(newAddress);

    const responses = [
      await request(app).get(ADDRESSES_URL).set(auth),
      await request(app).get(ADDRESS_URL).set(auth),
      await request(app).delete(ADDRESS_URL).set(auth),
    ];

    expect(responses.map((res) => res.status)).toStrictEqual([200, 200, 200]);
  });
});
