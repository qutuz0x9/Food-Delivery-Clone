import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requestLogger } from "../../../middlewares/request-logger.js";
import { requireRole } from "../../../middlewares/require-role.js";
import type { AuditActor } from "../../audit/index.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { AdminCitiesController } from "../admin.controller.js";
import { buildAdminCitiesRouter } from "../admin.routes.js";
import { CityAlreadyExistsError, CityNotFoundError } from "../cities.errors.js";
import type { CitiesService } from "../cities.service.js";
import type { AdminCityResponse } from "../cities.types.js";
import type { CreateCityInput, UpdateCityInput } from "../cities.validation.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const CITY_ID = "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21";
const BASE = "/admin/cities";

const city: AdminCityResponse = {
  id: CITY_ID,
  name: "Cairo",
  country: "Egypt",
  isActive: true,
  createdAt: "2026-10-01T00:00:00.000Z",
};

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.admin },
  realRequestId = false,
}: { caller?: AuthContext; realRequestId?: boolean } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const listAll = vi.fn(async (): Promise<AdminCityResponse[]> => [city]);
  const create = vi.fn(async (_input: CreateCityInput, _actor: AuditActor): Promise<AdminCityResponse> => city);
  const update = vi.fn(
    async (_cityId: string, _input: UpdateCityInput, _actor: AuditActor): Promise<AdminCityResponse> => city,
  );
  const app = express();
  if (realRequestId) app.use(requestLogger);
  app.use(express.json());
  app.use((req, _res, next) => {
    req.id ??= "req-1";
    next();
  });
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.admin),
    buildAdminCitiesRouter(new AdminCitiesController({ listAll, create, update } as unknown as CitiesService)),
  );
  app.use(errorHandler);
  return { app, listAll, create, update };
};

const asCustomer = { userId: USER_ID, role: ROLE_NAMES.customer };
const auth = { Authorization: "Bearer access-token" };

describe("GET /admin/cities", () => {
  it("answers 200 with every city", async () => {
    const { app, listAll } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cities retrieved successfully", data: { cities: [city] } });
    expect(listAll).toHaveBeenCalledOnce();
  });

  it("answers 401 without a token and 403 for a customer, and never lists", async () => {
    const asGuest = setup();
    const asOther = setup({ caller: asCustomer });

    const unauthenticated = await request(asGuest.app).get(BASE);
    const forbidden = await request(asOther.app).get(BASE).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");
    expect(asGuest.listAll).not.toHaveBeenCalled();
    expect(asOther.listAll).not.toHaveBeenCalled();
  });
});

describe("POST /admin/cities", () => {
  it("answers 201 and passes the parsed body and the actor built from the request", async () => {
    const { app, create } = setup();

    const res = await request(app)
      .post(BASE)
      .set(auth)
      .set("User-Agent", "AdminPanel/1.0")
      .send({ name: " alexandria ", country: "Egypt", isActive: false });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "City created successfully", data: { city } });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      { name: "Alexandria", country: "Egypt" },
      { userId: USER_ID, ipAddress: expect.any(String), userAgent: "AdminPanel/1.0", requestId: "req-1" },
    );
  });

  it.each([
    ["no", undefined],
    ["an empty", ""],
  ])("stores the user agent as unknown when the request has %s User-Agent", async (_name, userAgent) => {
    const { app, create } = setup();

    const call = request(app).post(BASE).set(auth);
    if (userAgent === undefined) call.unset("User-Agent");
    else call.set("User-Agent", userAgent);
    await call.send({ name: "Alexandria", country: "Egypt" });

    expect(create.mock.calls[0]?.[1].userAgent).toBe("unknown");
  });

  it("answers 400 for an invalid body and never creates", async () => {
    const { app, create } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: "" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields).sort()).toEqual(["country", "name"]);
    expect(create).not.toHaveBeenCalled();
  });

  it("answers 409 CITY_ALREADY_EXISTS for a duplicate", async () => {
    const { app, create } = setup();
    create.mockRejectedValueOnce(new CityAlreadyExistsError());

    const res = await request(app).post(BASE).set(auth).send({ name: "Cairo", country: "Egypt" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CITY_ALREADY_EXISTS");
  });

  it("answers 403 for a customer and never creates", async () => {
    const { app, create } = setup({ caller: asCustomer });

    const res = await request(app).post(BASE).set(auth).send({ name: "Cairo", country: "Egypt" });

    expect(res.status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("PATCH /admin/cities/:cityId", () => {
  it("answers 200 and passes the city id, the parsed body and the actor", async () => {
    const { app, update } = setup();

    const res = await request(app).patch(`${BASE}/${CITY_ID}`).set(auth).send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "City updated successfully", data: { city } });
    expect(update).toHaveBeenCalledExactlyOnceWith(
      CITY_ID,
      { isActive: false },
      { userId: USER_ID, ipAddress: expect.any(String), userAgent: expect.any(String), requestId: "req-1" },
    );
  });

  it("audits with the server's request id, never the client's X-Request-Id", async () => {
    const { app, update } = setup({ realRequestId: true });

    const res = await request(app).patch(`${BASE}/${CITY_ID}`).set(auth).set("X-Request-Id", "x").send({ isActive: false });

    const requestId = update.mock.calls[0]?.[2].requestId;
    expect(res.status).toBe(200);
    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(requestId).not.toBe("x");
    expect(res.headers["x-request-id"]).toBe(requestId);
  });

  it("answers 400 on cityId when it isn't a UUID, and never updates", async () => {
    const { app, update } = setup();

    const res = await request(app).patch(`${BASE}/cairo`).set(auth).send({ isActive: false });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["cityId"]);
    expect(update).not.toHaveBeenCalled();
  });

  it("answers 400 for an empty body and never updates", async () => {
    const { app, update } = setup();

    const res = await request(app).patch(`${BASE}/${CITY_ID}`).set(auth).send({});

    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    [new CityNotFoundError(), 404, "CITY_NOT_FOUND"],
    [new CityAlreadyExistsError(), 409, "CITY_ALREADY_EXISTS"],
  ])("answers %s with its status and code", async (error, status, code) => {
    const { app, update } = setup();
    update.mockRejectedValueOnce(error);

    const res = await request(app).patch(`${BASE}/${CITY_ID}`).set(auth).send({ name: "Giza" });

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const asGuest = setup();
    const asOther = setup({ caller: asCustomer });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${CITY_ID}`).send({ isActive: false });
    const forbidden = await request(asOther.app).patch(`${BASE}/${CITY_ID}`).set(auth).send({ isActive: false });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.update).not.toHaveBeenCalled();
    expect(asOther.update).not.toHaveBeenCalled();
  });
});
