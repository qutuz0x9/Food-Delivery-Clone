import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { DriverVehiclesController } from "../controllers/vehicles.controller.js";
import type { DriverVehiclesService } from "../driver-vehicles.service.js";
import { PlateNumberInUseError } from "../drivers.errors.js";
import type { DriverVehicleResponse } from "../drivers.types.js";
import type { CreateVehicleInput, UpdateVehicleInput } from "../drivers.validation.js";
import { buildDriverVehiclesRouter } from "../routes/vehicles.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const VEHICLE_ID = "cbc5f999-4a36-5ffc-8f59-e683862a1bb7";
const body = { vehicleType: "car", brand: "Toyota", model: "Yaris" };

const vehicle: DriverVehicleResponse = {
  id: VEHICLE_ID,
  vehicleType: "car",
  brand: "Toyota",
  model: "Yaris",
  color: null,
  plateNumber: null,
  manufactureYear: null,
  insuranceExpiryDate: null,
  isActive: true,
  createdAt: "2026-12-28T10:00:00.000Z",
};

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = (
  caller: AuthContext = { userId: USER_ID, role: ROLE_NAMES.driver },
  writeLimiter: RequestHandler = passThrough,
) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const list = vi.fn(async (_userId: string) => [vehicle]);
  const replaceActive = vi.fn(async (_userId: string, _input: CreateVehicleInput) => vehicle);
  const update = vi.fn(async (_userId: string, _vehicleId: string, _changes: UpdateVehicleInput) => vehicle);
  const controller = new DriverVehiclesController({ list, replaceActive, update } as unknown as DriverVehiclesService);
  const app = express();
  app.use(express.json());
  app.use(
    "/driver",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.driver),
    buildDriverVehiclesRouter(controller, writeLimiter),
  );
  app.use(errorHandler);
  return { app, list, replaceActive, update };
};

const auth = { Authorization: "Bearer access-token" };

describe("driver vehicle routes", () => {
  it("answers 200 with the list", async () => {
    const { app, list } = setup();

    const res = await request(app).get("/driver/vehicles").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Vehicles retrieved successfully", data: { vehicles: [vehicle] } });
    expect(list).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 201 and drops fields a driver must not set", async () => {
    const { app, replaceActive } = setup();

    const res = await request(app).post("/driver/vehicles").set(auth).send({ ...body, isActive: false, driverId: "x" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Vehicle added successfully", data: { vehicle } });
    expect(replaceActive).toHaveBeenCalledExactlyOnceWith(USER_ID, body);
  });

  it("answers 200 and passes only the sent change", async () => {
    const { app, update } = setup();

    const res = await request(app).patch(`/driver/vehicles/${VEHICLE_ID}`).set(auth).send({ color: null });

    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledExactlyOnceWith(USER_ID, VEHICLE_ID, { color: null });
  });

  it.each([
    ["post", "/driver/vehicles", {}],
    ["patch", `/driver/vehicles/${VEHICLE_ID}`, {}],
    ["patch", "/driver/vehicles/not-a-uuid", { color: "Red" }],
  ] as const)("answers 400 to %s %s %j", async (method, path, payload) => {
    const { app, replaceActive, update } = setup();

    const res = await request(app)[method](path).set(auth).send(payload);

    expect(res.status).toBe(400);
    expect(replaceActive).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("answers 409 for a plate that is taken", async () => {
    const { app, replaceActive } = setup();
    replaceActive.mockRejectedValueOnce(new PlateNumberInUseError());

    const res = await request(app).post("/driver/vehicles").set(auth).send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("VALUE_ALREADY_IN_USE");
  });

  it("answers 401 without a token and 403 for a customer", async () => {
    const anonymous = setup();
    const customer = setup({ userId: USER_ID, role: ROLE_NAMES.customer });

    expect((await request(anonymous.app).get("/driver/vehicles")).status).toBe(401);
    expect((await request(customer.app).post("/driver/vehicles").set(auth).send(body)).status).toBe(403);
    expect(customer.replaceActive).not.toHaveBeenCalled();
  });

  it("shares one limit between adding and updating", async () => {
    const { app, update } = setup(undefined, createRateLimiter({ windowMs: 60_000, limit: 1 }));
    await request(app).post("/driver/vehicles").set(auth).send(body);

    const res = await request(app).patch(`/driver/vehicles/${VEHICLE_ID}`).set(auth).send({ color: "Red" });

    expect(res.status).toBe(429);
    expect(update).not.toHaveBeenCalled();
  });
});
