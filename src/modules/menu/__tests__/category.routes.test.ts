import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "../../../common/errors/http-errors.js";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { MenuCategoryController } from "../controllers/category.controller.js";
import type { MenuCategoriesService } from "../menu-categories.service.js";
import { MenuCategoryHasItemsError, MenuCategoryNameInUseError, MenuCategoryNotFoundError } from "../menu.errors.js";
import type { MenuCategoryResponse } from "../menu.types.js";
import { buildMenuCategoriesRouter } from "../routes/category.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const CATEGORY_ID = "a7b8c9d0-e1f2-4a3b-8c9d-0e1f2a3b4c5d";
const BASE = "/restaurants/me/categories";

const category: MenuCategoryResponse = {
  id: CATEGORY_ID,
  name: "Starters",
  displayOrder: 1,
  isActive: true,
  createdAt: "2026-12-20T10:00:00.000Z",
};

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    list: vi.fn(async (_userId: string) => [category]),
    createOne: vi.fn(async (_userId: string, _input: unknown) => category),
    getOne: vi.fn(async (_userId: string, _categoryId: string) => category),
    updateOne: vi.fn(async (_userId: string, _categoryId: string, _input: unknown) => category),
    deleteOne: vi.fn(async (_userId: string, _categoryId: string) => undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildMenuCategoriesRouter(new MenuCategoryController(service as unknown as MenuCategoriesService)),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET /restaurants/me/categories", () => {
  it("answers 200 with the caller's sections", async () => {
    const { app, service } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Menu categories retrieved successfully",
      data: { categories: [category] },
    });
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
    service.list.mockRejectedValueOnce(new NotFoundError("Restaurant profile not found", "RESTAURANT_NOT_FOUND"));

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESTAURANT_NOT_FOUND");
  });
});

describe("POST /restaurants/me/categories", () => {
  it("answers 201 with the section and passes the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: " Starters ", displayOrder: 1, restaurantId: "x" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Menu category created successfully", data: { category } });
    expect(service.createOne).toHaveBeenCalledExactlyOnceWith(USER_ID, { name: "Starters", displayOrder: 1 });
  });

  it("answers 400 on displayOrder for a fraction, and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: "Starters", displayOrder: 1.5 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["displayOrder"]);
    expect(service.createOne).not.toHaveBeenCalled();
  });

  it("answers 409 MENU_CATEGORY_NAME_ALREADY_EXISTS for a taken name", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new MenuCategoryNameInUseError());

    const res = await request(app).post(BASE).set(auth).send({ name: "Starters" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MENU_CATEGORY_NAME_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for a driver, and never creates", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).post(BASE).send({ name: "Starters" });
    const forbidden = await request(asDriver.app).post(BASE).set(auth).send({ name: "Starters" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.createOne).not.toHaveBeenCalled();
    expect(asDriver.service.createOne).not.toHaveBeenCalled();
  });
});

describe("GET /restaurants/me/categories/:categoryId", () => {
  it("answers 200 with the section and passes the id", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu category retrieved successfully", data: { category } });
    expect(service.getOne).toHaveBeenCalledExactlyOnceWith(USER_ID, CATEGORY_ID);
  });

  it("answers 400 on categoryId for an id that isn't a UUID, and never reads", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["categoryId"]);
    expect(service.getOne).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_CATEGORY_NOT_FOUND for another restaurant's section", async () => {
    const { app, service } = setup();
    service.getOne.mockRejectedValueOnce(new MenuCategoryNotFoundError());

    const res = await request(app).get(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_CATEGORY_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for an admin, and never reads", async () => {
    const asGuest = setup();
    const asAdmin = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.admin } });

    const unauthenticated = await request(asGuest.app).get(`${BASE}/${CATEGORY_ID}`);
    const forbidden = await request(asAdmin.app).get(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.getOne).not.toHaveBeenCalled();
    expect(asAdmin.service.getOne).not.toHaveBeenCalled();
  });
});

describe("PATCH /restaurants/me/categories/:categoryId", () => {
  it("answers 200 with the section and passes the id and the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${CATEGORY_ID}`).set(auth).send({ displayOrder: null });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu category updated successfully", data: { category } });
    expect(service.updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, CATEGORY_ID, { displayOrder: null });
  });

  it("answers 400 for an empty body, and never updates", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${CATEGORY_ID}`).set(auth).send({});

    expect(res.status).toBe(400);
    expect(service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_CATEGORY_NOT_FOUND for another restaurant's section", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new MenuCategoryNotFoundError());

    const res = await request(app).patch(`${BASE}/${CATEGORY_ID}`).set(auth).send({ isActive: false });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_CATEGORY_NOT_FOUND");
  });

  it("answers 409 MENU_CATEGORY_NAME_ALREADY_EXISTS when reactivating onto a taken name", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new MenuCategoryNameInUseError());

    const res = await request(app).patch(`${BASE}/${CATEGORY_ID}`).set(auth).send({ isActive: true });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MENU_CATEGORY_NAME_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${CATEGORY_ID}`).send({ isActive: false });
    const forbidden = await request(asCustomer.app).patch(`${BASE}/${CATEGORY_ID}`).set(auth).send({ isActive: false });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateOne).not.toHaveBeenCalled();
    expect(asCustomer.service.updateOne).not.toHaveBeenCalled();
  });
});

describe("DELETE /restaurants/me/categories/:categoryId", () => {
  it("answers 200 with null data and passes the id", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu category deleted successfully", data: null });
    expect(service.deleteOne).toHaveBeenCalledExactlyOnceWith(USER_ID, CATEGORY_ID);
  });

  it("answers 400 on categoryId for an id that isn't a UUID, and never deletes", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["categoryId"]);
    expect(service.deleteOne).not.toHaveBeenCalled();
  });

  it("answers 409 MENU_CATEGORY_HAS_ITEMS while items point at the section", async () => {
    const { app, service } = setup();
    service.deleteOne.mockRejectedValueOnce(new MenuCategoryHasItemsError());

    const res = await request(app).delete(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MENU_CATEGORY_HAS_ITEMS");
  });

  it("answers 404 MENU_CATEGORY_NOT_FOUND for another restaurant's section", async () => {
    const { app, service } = setup();
    service.deleteOne.mockRejectedValueOnce(new MenuCategoryNotFoundError());

    const res = await request(app).delete(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_CATEGORY_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for a driver, and never deletes", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).delete(`${BASE}/${CATEGORY_ID}`);
    const forbidden = await request(asDriver.app).delete(`${BASE}/${CATEGORY_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.deleteOne).not.toHaveBeenCalled();
    expect(asDriver.service.deleteOne).not.toHaveBeenCalled();
  });
});
