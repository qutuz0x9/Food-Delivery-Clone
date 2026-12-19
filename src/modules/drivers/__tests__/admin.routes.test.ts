import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import type { AuditActor } from "../../audit/index.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { AdminDriversController } from "../controllers/admin.controller.js";
import { DriverNotFoundError, DriverStatusUnchangedError } from "../drivers.errors.js";
import type { DriversService } from "../drivers.service.js";
import type { AdminDriverSummary } from "../drivers.types.js";
import { buildAdminDriversRouter } from "../routes/admin.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const DRIVER_ID = "e035c191-7d58-42be-9f78-c9a9351192dd";
const URL = `/admin/drivers/${DRIVER_ID}/status`;

const driver: AdminDriverSummary = {
  id: DRIVER_ID,
  userId: "0611da80-d0d0-435a-8bf9-6503cef2f460",
  firstName: "Omar",
  lastName: "Hassan",
  email: "omar.hassan@example.com",
  phoneNumber: "+201001234567",
  workingCity: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
  status: "active",
  availabilityStatus: "offline",
  accountStatus: "active",
  rating: 0,
  totalDeliveries: 0,
  createdAt: "2026-12-17T10:00:00.000Z",
};

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.admin } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const setStatus = vi.fn(
    async (_driverId: string, _status: string, _actor: AuditActor): Promise<AdminDriverSummary> => driver,
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.id = "req-1";
    next();
  });
  app.use(
    "/admin/drivers",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.admin),
    buildAdminDriversRouter(new AdminDriversController({ setStatus } as unknown as DriversService)),
  );
  app.use(errorHandler);
  return { app, setStatus };
};

const auth = { Authorization: "Bearer access-token" };

describe("PATCH /admin/drivers/:driverId/status", () => {
  it("answers 200 with the driver and passes the id, the status and the actor built from the request", async () => {
    const { app, setStatus } = setup();

    const res = await request(app).patch(URL).set(auth).set("User-Agent", "AdminPanel/1.0").send({ status: "active" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Driver status updated successfully", data: { driver } });
    expect(setStatus).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, "active", {
      userId: USER_ID,
      ipAddress: expect.any(String),
      userAgent: "AdminPanel/1.0",
      requestId: "req-1",
    });
  });

  it.each([
    ["pending", { status: "pending" }],
    ["an unknown status", { status: "suspended" }],
    ["no status", {}],
  ])("answers 400 on status for %s, and never changes the driver", async (_name, body) => {
    const { app, setStatus } = setup();

    const res = await request(app).patch(URL).set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["status"]);
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("answers 400 on driverId when it isn't a UUID, and never changes the driver", async () => {
    const { app, setStatus } = setup();

    const res = await request(app).patch("/admin/drivers/driver-1/status").set(auth).send({ status: "active" });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["driverId"]);
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a driver, and never changes the driver", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).patch(URL).send({ status: "active" });
    const forbidden = await request(asDriver.app).patch(URL).set(auth).send({ status: "active" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");
    expect(asGuest.setStatus).not.toHaveBeenCalled();
    expect(asDriver.setStatus).not.toHaveBeenCalled();
  });

  it("answers 404 DRIVER_NOT_FOUND for an unknown driver", async () => {
    const { app, setStatus } = setup();
    setStatus.mockRejectedValueOnce(new DriverNotFoundError());

    const res = await request(app).patch(URL).set(auth).send({ status: "active" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("DRIVER_NOT_FOUND");
  });

  it("answers 409 DRIVER_STATUS_UNCHANGED when the driver already has the status", async () => {
    const { app, setStatus } = setup();
    setStatus.mockRejectedValueOnce(new DriverStatusUnchangedError());

    const res = await request(app).patch(URL).set(auth).send({ status: "active" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DRIVER_STATUS_UNCHANGED");
  });
});
