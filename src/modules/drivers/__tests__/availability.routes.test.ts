import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { DriverAvailabilityController } from "../controllers/availability.controller.js";
import type { DriverAvailabilityService } from "../driver-availability.service.js";
import { DriverNotActiveError, LocationAlreadyRecordedError } from "../drivers.errors.js";
import type { DriverAvailabilityResponse } from "../drivers.types.js";
import type { RecordLocationInput, UpdateAvailabilityInput } from "../drivers.validation.js";
import { buildDriverAvailabilityRouter } from "../routes/availability.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const RECORDED_AT = "2026-12-31T10:00:00.000Z";
const auth = { Authorization: "Bearer access-token" };
const availability: DriverAvailabilityResponse = { status: "active", availabilityStatus: "available" };
const position = { latitude: 30.0561, longitude: 31.2394 };

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = (role: AuthContext["role"] = ROLE_NAMES.driver, locationLimiter: RequestHandler = passThrough) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => ({ userId: USER_ID, role }));
  const getAvailability = vi.fn(async (_userId: string) => availability);
  const setAvailability = vi.fn(async (_userId: string, _input: UpdateAvailabilityInput) => availability);
  const recordLocation = vi.fn(async (_userId: string, _input: RecordLocationInput) => RECORDED_AT);
  const service = { getAvailability, setAvailability, recordLocation } as unknown as DriverAvailabilityService;
  const app = express();
  app.use(express.json());
  app.use(
    "/driver",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.driver),
    buildDriverAvailabilityRouter(new DriverAvailabilityController(service), locationLimiter),
  );
  app.use(errorHandler);
  return { app, getAvailability, setAvailability, recordLocation };
};

describe("driver availability routes", () => {
  it("answers 200 with the availability", async () => {
    const { app, getAvailability } = setup();

    const res = await request(app).get("/driver/availability").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Availability retrieved successfully", data: { availability } });
    expect(getAvailability).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 200 to a change and drops fields a driver must not set", async () => {
    const { app, setAvailability } = setup();

    const res = await request(app)
      .patch("/driver/availability")
      .set(auth)
      .send({ availabilityStatus: "available", status: "active" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Availability updated successfully", data: { availability } });
    expect(setAvailability).toHaveBeenCalledExactlyOnceWith(USER_ID, { availabilityStatus: "available" });
  });

  it("answers 201 to a location and drops a driver id from the body", async () => {
    const { app, recordLocation } = setup();

    const res = await request(app).post("/driver/location").set(auth).send({ ...position, driverId: "someone-else" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Location recorded successfully",
      data: { recordedAt: RECORDED_AT },
    });
    expect(recordLocation).toHaveBeenCalledExactlyOnceWith(USER_ID, position);
  });

  it.each([
    ["patch", "/driver/availability", { availabilityStatus: "busy" }],
    ["post", "/driver/location", { ...position, latitude: 91 }],
  ] as const)("answers 400 to %s %s %j", async (method, path, body) => {
    const { app, setAvailability, recordLocation } = setup();

    const res = await request(app)[method](path).set(auth).send(body);

    expect(res.status).toBe(400);
    expect(setAvailability).not.toHaveBeenCalled();
    expect(recordLocation).not.toHaveBeenCalled();
  });

  it("answers 403 to a driver who isn't active and 409 to a repeated time", async () => {
    const { app, setAvailability, recordLocation } = setup();
    setAvailability.mockRejectedValueOnce(new DriverNotActiveError());
    recordLocation.mockRejectedValueOnce(new LocationAlreadyRecordedError());

    const change = await request(app).patch("/driver/availability").set(auth).send({ availabilityStatus: "available" });
    const location = await request(app).post("/driver/location").set(auth).send(position);

    expect([change.status, change.body.error.code]).toStrictEqual([403, "DRIVER_NOT_ACTIVE"]);
    expect([location.status, location.body.error.code]).toStrictEqual([409, "LOCATION_ALREADY_RECORDED"]);
  });

  it.each([
    ["get", "/driver/availability"],
    ["patch", "/driver/availability"],
    ["post", "/driver/location"],
  ] as const)("answers 401 without a token and 403 for a customer to %s %s", async (method, path) => {
    expect((await request(setup().app)[method](path)).status).toBe(401);
    expect((await request(setup(ROLE_NAMES.customer).app)[method](path).set(auth)).status).toBe(403);
  });

  it("limits locations but not availability", async () => {
    const { app, recordLocation } = setup(undefined, createRateLimiter({ windowMs: 60_000, limit: 1 }));
    await request(app).post("/driver/location").set(auth).send(position);

    expect((await request(app).post("/driver/location").set(auth).send(position)).status).toBe(429);
    expect((await request(app).get("/driver/availability").set(auth)).status).toBe(200);
    expect(recordLocation).toHaveBeenCalledOnce();
  });
});
