import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { RestaurantBranchController } from "../controllers/branch.controller.js";
import type { RestaurantBranchesService } from "../restaurant-branches.service.js";
import { BranchCityNotAvailableError, BranchLabelInUseError, BranchNotFoundError } from "../restaurants.errors.js";
import type { RestaurantBranchResponse } from "../restaurants.types.js";
import { buildRestaurantBranchesRouter } from "../routes/branch.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const BRANCH_ID = "8c1f0a52-3b7d-4e9a-a6c4-2d5e7f9b1a30";
const CITY_ID = "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21";
const BASE = "/restaurants/me/branches";

const branch: RestaurantBranchResponse = {
  id: BRANCH_ID,
  label: "Ramses Branch",
  city: { id: CITY_ID, name: "Cairo", country: "Egypt" },
  street: "15 Ramses St",
  building: null,
  latitude: 30.0561,
  longitude: 31.2394,
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: null,
};

const body = { label: "Ramses Branch", cityId: CITY_ID, street: "15 Ramses St", latitude: 30.0561, longitude: 31.2394 };

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    list: vi.fn(async (_userId: string) => [branch]),
    createOne: vi.fn(async (_userId: string, _input: unknown) => branch),
    getOne: vi.fn(async (_userId: string, _branchId: string) => branch),
    updateOne: vi.fn(async (_userId: string, _branchId: string, _input: unknown) => branch),
    setAvailability: vi.fn(async (_userId: string, branchId: string, input: { availabilityStatus: string }) => ({
      branchId,
      availabilityStatus: input.availabilityStatus,
    })),
  };
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildRestaurantBranchesRouter(new RestaurantBranchController(service as unknown as RestaurantBranchesService)),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET /restaurants/me/branches", () => {
  it("answers 200 with the caller's branches", async () => {
    const { app, service } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Branches retrieved successfully", data: { branches: [branch] } });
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
});

describe("POST /restaurants/me/branches", () => {
  it("answers 201 with the branch and passes the caller and the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ ...body, label: " Ramses Branch ", isActive: false });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Branch created successfully", data: { branch } });
    expect(service.createOne).toHaveBeenCalledExactlyOnceWith(USER_ID, body);
  });

  it("answers 400 for an invalid body and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ ...body, latitude: 91 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["latitude"]);
    expect(service.createOne).not.toHaveBeenCalled();
  });

  it("answers 400 on cityId for an inactive city", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new BranchCityNotAvailableError("cityId"));

    const res = await request(app).post(BASE).set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { cityId: "City not found or not active" } });
  });

  it("answers 409 BRANCH_LABEL_ALREADY_EXISTS for a taken label", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new BranchLabelInUseError());

    const res = await request(app).post(BASE).set(auth).send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BRANCH_LABEL_ALREADY_EXISTS");
  });
});

describe("GET /restaurants/me/branches/:branchId", () => {
  it("answers 200 with the branch", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/${BRANCH_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Branch retrieved successfully", data: { branch } });
    expect(service.getOne).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID);
  });

  it("answers 404 BRANCH_NOT_FOUND for another restaurant's branch", async () => {
    const { app, service } = setup();
    service.getOne.mockRejectedValueOnce(new BranchNotFoundError());

    const res = await request(app).get(`${BASE}/${BRANCH_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BRANCH_NOT_FOUND");
  });

  it("answers 400 on branchId when it isn't a UUID, and never reads", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/main`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["branchId"]);
    expect(service.getOne).not.toHaveBeenCalled();
  });
});

describe("PATCH /restaurants/me/branches/:branchId", () => {
  it("answers 200 and passes only the parsed fields", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}`).set(auth).send({ isActive: false, availabilityStatus: "open" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Branch updated successfully", data: { branch } });
    expect(service.updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID, { isActive: false });
  });

  it("answers 400 for an empty body and never updates", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}`).set(auth).send({});

    expect(res.status).toBe(400);
    expect(service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 404 and 409 from the service", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new BranchNotFoundError()).mockRejectedValueOnce(new BranchLabelInUseError());

    const missing = await request(app).patch(`${BASE}/${BRANCH_ID}`).set(auth).send({ label: "Main" });
    const taken = await request(app).patch(`${BASE}/${BRANCH_ID}`).set(auth).send({ label: "Main" });

    expect(missing.status).toBe(404);
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe("BRANCH_LABEL_ALREADY_EXISTS");
  });
});

describe("PATCH /restaurants/me/branches/:branchId/availability", () => {
  it("answers 200 with the branch id and the new availability", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}/availability`).set(auth).send({ availabilityStatus: "busy" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Branch availability updated successfully",
      data: { branchId: BRANCH_ID, availabilityStatus: "busy" },
    });
    expect(service.setAvailability).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID, { availabilityStatus: "busy" });
  });

  it("answers 400 on availabilityStatus for an unknown value, and never changes it", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}/availability`).set(auth).send({ availabilityStatus: "paused" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["availabilityStatus"]);
    expect(service.setAvailability).not.toHaveBeenCalled();
  });

  it("answers 404 BRANCH_NOT_FOUND for another restaurant's branch", async () => {
    const { app, service } = setup();
    service.setAvailability.mockRejectedValueOnce(new BranchNotFoundError());

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}/availability`).set(auth).send({ availabilityStatus: "open" });

    expect(res.status).toBe(404);
  });

  it("answers 403 for a driver and never changes it", async () => {
    const { app, service } = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const res = await request(app).patch(`${BASE}/${BRANCH_ID}/availability`).set(auth).send({ availabilityStatus: "open" });

    expect(res.status).toBe(403);
    expect(service.setAvailability).not.toHaveBeenCalled();
  });
});
