import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { RestaurantCuisineController } from "../controllers/cuisine.controller.js";
import type { RestaurantCuisinesService } from "../restaurant-cuisines.service.js";
import { CuisineNameInUseError, CuisineNotFoundError, RestaurantNotFoundError } from "../restaurants.errors.js";
import type { CuisineResponse } from "../restaurants.types.js";
import { buildRestaurantCuisinesRouter } from "../routes/cuisine.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const CUISINE_ID = "be039fa3-0f24-4823-9892-d9f50ffb70ed";
const BASE = "/restaurants/me/cuisines";

const cuisine: CuisineResponse = {
  id: CUISINE_ID,
  name: "Grills",
  isActive: true,
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: null,
};

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    list: vi.fn(async (_userId: string) => [cuisine]),
    createOne: vi.fn(async (_userId: string, _input: unknown) => cuisine),
    updateOne: vi.fn(async (_userId: string, _cuisineId: string, _input: unknown) => cuisine),
    deleteOne: vi.fn(async (_userId: string, _cuisineId: string) => undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildRestaurantCuisinesRouter(new RestaurantCuisineController(service as unknown as RestaurantCuisinesService)),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET /restaurants/me/cuisines", () => {
  it("answers 200 with the caller's tags", async () => {
    const { app, service } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cuisines retrieved successfully", data: { cuisines: [cuisine] } });
    expect(service.list).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and 403 for a customer, and never lists", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).get(BASE);
    const forbidden = await request(asCustomer.app).get(BASE).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.list).not.toHaveBeenCalled();
    expect(asCustomer.service.list).not.toHaveBeenCalled();
  });

  it("answers 404 RESTAURANT_NOT_FOUND without a restaurant profile", async () => {
    const { app, service } = setup();
    service.list.mockRejectedValueOnce(new RestaurantNotFoundError());

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESTAURANT_NOT_FOUND");
  });
});

describe("POST /restaurants/me/cuisines", () => {
  it("answers 201 with the tag and passes the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: " Grills ", restaurantId: "someone-else" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Cuisine created successfully", data: { cuisine } });
    expect(service.createOne).toHaveBeenCalledExactlyOnceWith(USER_ID, { name: "Grills" });
  });

  it("answers 400 on name for an empty name, and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: "" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["name"]);
    expect(service.createOne).not.toHaveBeenCalled();
  });

  it("answers 409 CUISINE_ALREADY_EXISTS for a taken name", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new CuisineNameInUseError());

    const res = await request(app).post(BASE).set(auth).send({ name: "Grills" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CUISINE_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for a driver, and never creates", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).post(BASE).send({ name: "Grills" });
    const forbidden = await request(asDriver.app).post(BASE).set(auth).send({ name: "Grills" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.createOne).not.toHaveBeenCalled();
    expect(asDriver.service.createOne).not.toHaveBeenCalled();
  });
});

describe("PATCH /restaurants/me/cuisines/:cuisineId", () => {
  it("answers 200 with the tag and passes the id and the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${CUISINE_ID}`).set(auth).send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cuisine updated successfully", data: { cuisine } });
    expect(service.updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, CUISINE_ID, { isActive: false });
  });

  it("answers 400 for an empty body or a bad cuisineId, and never updates", async () => {
    const { app, service } = setup();

    const empty = await request(app).patch(`${BASE}/${CUISINE_ID}`).set(auth).send({});
    const badId = await request(app).patch(`${BASE}/abc`).set(auth).send({ isActive: false });

    expect(empty.status).toBe(400);
    expect(badId.status).toBe(400);
    expect(Object.keys(badId.body.error.fields)).toEqual(["cuisineId"]);
    expect(service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 404 CUISINE_NOT_FOUND for another restaurant's tag", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new CuisineNotFoundError());

    const res = await request(app).patch(`${BASE}/${CUISINE_ID}`).set(auth).send({ isActive: false });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CUISINE_NOT_FOUND");
  });

  it("answers 409 CUISINE_ALREADY_EXISTS when renaming to a taken name", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new CuisineNameInUseError());

    const res = await request(app).patch(`${BASE}/${CUISINE_ID}`).set(auth).send({ name: "Burgers" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CUISINE_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for an admin, and never updates", async () => {
    const asGuest = setup();
    const asAdmin = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.admin } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${CUISINE_ID}`).send({ isActive: false });
    const forbidden = await request(asAdmin.app).patch(`${BASE}/${CUISINE_ID}`).set(auth).send({ isActive: false });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateOne).not.toHaveBeenCalled();
    expect(asAdmin.service.updateOne).not.toHaveBeenCalled();
  });
});

describe("DELETE /restaurants/me/cuisines/:cuisineId", () => {
  it("answers 200 with null data and passes the id", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${CUISINE_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cuisine deleted successfully", data: null });
    expect(service.deleteOne).toHaveBeenCalledExactlyOnceWith(USER_ID, CUISINE_ID);
  });

  it("answers 400 on cuisineId for an id that isn't a UUID, and never deletes", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["cuisineId"]);
    expect(service.deleteOne).not.toHaveBeenCalled();
  });

  it("answers 404 CUISINE_NOT_FOUND for another restaurant's tag", async () => {
    const { app, service } = setup();
    service.deleteOne.mockRejectedValueOnce(new CuisineNotFoundError());

    const res = await request(app).delete(`${BASE}/${CUISINE_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CUISINE_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for a customer, and never deletes", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).delete(`${BASE}/${CUISINE_ID}`);
    const forbidden = await request(asCustomer.app).delete(`${BASE}/${CUISINE_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.deleteOne).not.toHaveBeenCalled();
    expect(asCustomer.service.deleteOne).not.toHaveBeenCalled();
  });
});
