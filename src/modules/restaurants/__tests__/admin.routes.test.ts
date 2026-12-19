import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { Page } from "../../../common/pagination.js";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { AdminRestaurantsController } from "../controllers/admin.controller.js";
import { RestaurantNotFoundError, RestaurantNotPendingError } from "../restaurants.errors.js";
import type { AuditActor } from "../../audit/index.js";
import type { RestaurantsService } from "../restaurants.service.js";
import type { AdminRestaurantDetail, AdminRestaurantSummary, RegistrationDecision } from "../restaurants.types.js";
import type { AdminRestaurantListQuery } from "../restaurants.validation.js";
import { buildAdminRestaurantsRouter } from "../routes/admin.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const RESTAURANT_ID = "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f";
const BASE = "/admin/restaurants";

const summary: AdminRestaurantSummary = {
  id: RESTAURANT_ID,
  userId: "07ec6df2-5235-52c2-9fcb-192cf74ff85c",
  name: "Nile Grill House",
  email: "contact@nilegrill.example.com",
  phoneNumber: "+201234567890",
  status: "pending",
  accountStatus: "active",
  branchCount: 1,
  ratingAverage: 0,
  ratingCount: 0,
  createdAt: "2026-12-17T10:00:00.000Z",
};

const page: Page<AdminRestaurantSummary> = {
  items: [summary],
  pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
};

const detail: AdminRestaurantDetail = {
  ...summary,
  description: null,
  logoUrl: null,
  coverImageUrl: null,
  minimumOrderAmount: 0,
  deliveryFee: 0,
  estimatedDeliveryTime: null,
  branches: [],
  updatedAt: null,
};

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.admin } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const listForAdmin = vi.fn(async (_query: AdminRestaurantListQuery): Promise<Page<AdminRestaurantSummary>> => page);
  const getForAdmin = vi.fn(async (_restaurantId: string): Promise<AdminRestaurantDetail> => detail);
  const decideRegistration = vi.fn(
    async (_restaurantId: string, _decision: RegistrationDecision, _actor: AuditActor): Promise<AdminRestaurantSummary> =>
      summary,
  );
  const app = express();
  app.use((req, _res, next) => {
    req.id = "req-1";
    next();
  });
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.admin),
    buildAdminRestaurantsRouter(
      new AdminRestaurantsController({ listForAdmin, getForAdmin, decideRegistration } as unknown as RestaurantsService),
    ),
  );
  app.use(errorHandler);
  return { app, listForAdmin, getForAdmin, decideRegistration };
};

const auth = { Authorization: "Bearer access-token" };
const asCustomer = { userId: USER_ID, role: ROLE_NAMES.customer };

describe("GET /admin/restaurants", () => {
  it("answers 200 with the restaurants and the pagination", async () => {
    const { app } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurants retrieved successfully",
      data: { restaurants: [summary], pagination: page.pagination },
    });
  });

  it("passes the parsed query: numbers coerced, search trimmed, defaults filled, unknown keys dropped", async () => {
    const { app, listForAdmin } = setup();

    await request(app)
      .get(BASE)
      .query({ status: "pending", search: "  nile ", page: "2", sort: "name" })
      .set(auth);

    expect(listForAdmin).toHaveBeenCalledExactlyOnceWith({ status: "pending", search: "nile", page: 2, limit: 20 });
  });

  it.each([
    ["page", "abc"],
    ["limit", "1000"],
    ["status", "deleted"],
    ["cityId", "cairo"],
  ])("answers 400 on %s=%s and never lists", async (field, value) => {
    const { app, listForAdmin } = setup();

    const res = await request(app).get(BASE).query({ [field]: value }).set(auth);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
    expect(listForAdmin).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a customer, and never lists", async () => {
    const asGuest = setup();
    const asOther = setup({ caller: asCustomer });

    const unauthenticated = await request(asGuest.app).get(BASE);
    const forbidden = await request(asOther.app).get(BASE).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");
    expect(asGuest.listForAdmin).not.toHaveBeenCalled();
    expect(asOther.listForAdmin).not.toHaveBeenCalled();
  });
});

describe("GET /admin/restaurants/:restaurantId", () => {
  it("answers 200 with the restaurant", async () => {
    const { app, getForAdmin } = setup();

    const res = await request(app).get(`${BASE}/${RESTAURANT_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Restaurant retrieved successfully", data: { restaurant: detail } });
    expect(getForAdmin).toHaveBeenCalledExactlyOnceWith(RESTAURANT_ID);
  });

  it("answers 400 on restaurantId when it isn't a UUID, and never reads", async () => {
    const { app, getForAdmin } = setup();

    const res = await request(app).get(`${BASE}/42`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["restaurantId"]);
    expect(getForAdmin).not.toHaveBeenCalled();
  });

  it("answers 404 RESTAURANT_NOT_FOUND for an unknown or deleted restaurant", async () => {
    const { app, getForAdmin } = setup();
    getForAdmin.mockRejectedValueOnce(new RestaurantNotFoundError());

    const res = await request(app).get(`${BASE}/${RESTAURANT_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESTAURANT_NOT_FOUND");
  });

  it("answers 403 for a customer and never reads", async () => {
    const { app, getForAdmin } = setup({ caller: asCustomer });

    const res = await request(app).get(`${BASE}/${RESTAURANT_ID}`).set(auth);

    expect(res.status).toBe(403);
    expect(getForAdmin).not.toHaveBeenCalled();
  });
});

describe.each(["approve", "reject"] as const)("POST /admin/restaurants/:restaurantId/%s", (decision) => {
  const url = `${BASE}/${RESTAURANT_ID}/${decision}`;

  it("answers 200 with the restaurant and passes the decision and the actor built from the request", async () => {
    const { app, decideRegistration } = setup();

    const res = await request(app).post(url).set(auth).set("User-Agent", "AdminPanel/1.0").send({ reason: "ignored" });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant status updated successfully",
      data: { restaurant: summary },
    });
    expect(decideRegistration).toHaveBeenCalledExactlyOnceWith(RESTAURANT_ID, decision, {
      userId: USER_ID,
      ipAddress: expect.any(String),
      userAgent: "AdminPanel/1.0",
      requestId: "req-1",
    });
  });

  it("answers 400 on restaurantId when it isn't a UUID, and never decides", async () => {
    const { app, decideRegistration } = setup();

    const res = await request(app).post(`${BASE}/42/${decision}`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["restaurantId"]);
    expect(decideRegistration).not.toHaveBeenCalled();
  });

  it.each([
    [new RestaurantNotFoundError(), 404, "RESTAURANT_NOT_FOUND"],
    [new RestaurantNotPendingError(), 409, "RESTAURANT_NOT_PENDING"],
  ])("answers %s with its status and code", async (error, status, code) => {
    const { app, decideRegistration } = setup();
    decideRegistration.mockRejectedValueOnce(error);

    const res = await request(app).post(url).set(auth);

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 401 without a token and 403 for a customer, and never decides", async () => {
    const asGuest = setup();
    const asOther = setup({ caller: asCustomer });

    const unauthenticated = await request(asGuest.app).post(url);
    const forbidden = await request(asOther.app).post(url).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.decideRegistration).not.toHaveBeenCalled();
    expect(asOther.decideRegistration).not.toHaveBeenCalled();
  });
});
