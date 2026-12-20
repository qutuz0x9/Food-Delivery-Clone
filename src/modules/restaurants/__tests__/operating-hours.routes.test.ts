import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { BranchOperatingHoursController } from "../controllers/operating-hours.controller.js";
import type { RestaurantOperatingHoursService } from "../restaurant-operating-hours.service.js";
import { BranchNotFoundError, OpenDayNeedsHoursError, OperatingHourNotFoundError } from "../restaurants.errors.js";
import type { OperatingHourResponse } from "../restaurants.types.js";
import { buildBranchOperatingHoursRouter } from "../routes/operating-hours.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const BRANCH_ID = "8c1f0a52-3b7d-4e9a-a6c4-2d5e7f9b1a30";
const HOUR_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const BASE = `/restaurants/me/branches/${BRANCH_ID}/operating-hours`;

const hour: OperatingHourResponse = { id: HOUR_ID, dayOfWeek: 1, opensAt: "10:00", closesAt: "22:00", isClosed: false };

const week = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, opensAt: "09:00", closesAt: "23:00", isClosed: false }));

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    list: vi.fn(async (_userId: string, _branchId: string) => [hour]),
    replaceWeek: vi.fn(async (_userId: string, _branchId: string, _input: unknown) => [hour]),
    updateOne: vi.fn(async (_userId: string, _branchId: string, _hourId: string, _input: unknown) => hour),
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/restaurants/me/branches/:branchId/operating-hours",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildBranchOperatingHoursRouter(
      new BranchOperatingHoursController(service as unknown as RestaurantOperatingHoursService),
    ),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET /restaurants/me/branches/:branchId/operating-hours", () => {
  it("answers 200 with the branch's hours", async () => {
    const { app, service } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Operating hours retrieved successfully",
      data: { operatingHours: [hour] },
    });
    expect(service.list).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID);
  });

  it("answers 401 without a token and 403 for a driver, and never lists", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).get(BASE);
    const forbidden = await request(asDriver.app).get(BASE).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.list).not.toHaveBeenCalled();
    expect(asDriver.service.list).not.toHaveBeenCalled();
  });

  it("answers 400 on branchId for an id that isn't a UUID, and never lists", async () => {
    const { app, service } = setup();

    const res = await request(app).get("/restaurants/me/branches/abc/operating-hours").set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["branchId"]);
    expect(service.list).not.toHaveBeenCalled();
  });

  it("answers 404 BRANCH_NOT_FOUND for another restaurant's branch", async () => {
    const { app, service } = setup();
    service.list.mockRejectedValueOnce(new BranchNotFoundError());

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BRANCH_NOT_FOUND");
  });
});

describe("PUT /restaurants/me/branches/:branchId/operating-hours", () => {
  it("answers 200 with the new week and passes the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).put(BASE).set(auth).send({ operatingHours: week, extra: true });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Operating hours updated successfully",
      data: { operatingHours: [hour] },
    });
    expect(service.replaceWeek).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID, { operatingHours: week });
  });

  it("answers 400 for a week with a missing day, and never replaces", async () => {
    const { app, service } = setup();

    const res = await request(app).put(BASE).set(auth).send({ operatingHours: week.slice(1) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(service.replaceWeek).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a customer, and never replaces", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).put(BASE).send({ operatingHours: week });
    const forbidden = await request(asCustomer.app).put(BASE).set(auth).send({ operatingHours: week });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.replaceWeek).not.toHaveBeenCalled();
    expect(asCustomer.service.replaceWeek).not.toHaveBeenCalled();
  });

  it("answers 404 BRANCH_NOT_FOUND for another restaurant's branch", async () => {
    const { app, service } = setup();
    service.replaceWeek.mockRejectedValueOnce(new BranchNotFoundError());

    const res = await request(app).put(BASE).set(auth).send({ operatingHours: week });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BRANCH_NOT_FOUND");
  });
});

describe("PATCH /restaurants/me/branches/:branchId/operating-hours/:operatingHourId", () => {
  it("answers 200 with the day and passes both ids and the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${HOUR_ID}`).set(auth).send({ opensAt: " 10:00 " });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Operating hour updated successfully", data: { operatingHour: hour } });
    expect(service.updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, BRANCH_ID, HOUR_ID, { opensAt: "10:00" });
  });

  it("answers 400 for an empty body or a bad operatingHourId, and never updates", async () => {
    const { app, service } = setup();

    const empty = await request(app).patch(`${BASE}/${HOUR_ID}`).set(auth).send({});
    const badId = await request(app).patch(`${BASE}/abc`).set(auth).send({ isClosed: true });

    expect(empty.status).toBe(400);
    expect(badId.status).toBe(400);
    expect(Object.keys(badId.body.error.fields)).toEqual(["operatingHourId"]);
    expect(service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for an admin, and never updates", async () => {
    const asGuest = setup();
    const asAdmin = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.admin } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${HOUR_ID}`).send({ isClosed: true });
    const forbidden = await request(asAdmin.app).patch(`${BASE}/${HOUR_ID}`).set(auth).send({ isClosed: true });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateOne).not.toHaveBeenCalled();
    expect(asAdmin.service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 404 OPERATING_HOUR_NOT_FOUND for a day of another branch", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new OperatingHourNotFoundError());

    const res = await request(app).patch(`${BASE}/${HOUR_ID}`).set(auth).send({ isClosed: true });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("OPERATING_HOUR_NOT_FOUND");
  });

  it("answers 400 on opensAt and closesAt when the day would be open without hours", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new OpenDayNeedsHoursError());

    const res = await request(app).patch(`${BASE}/${HOUR_ID}`).set(auth).send({ isClosed: false });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(Object.keys(res.body.error.fields)).toEqual(["opensAt", "closesAt"]);
  });
});
