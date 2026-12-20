import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { MenuItemController } from "../controllers/item.controller.js";
import type { MenuItemsService } from "../menu-items.service.js";
import {
  MenuItemCategoryNotAvailableError,
  MenuItemInUseError,
  MenuItemNameInUseError,
  MenuItemNotFoundError,
} from "../menu.errors.js";
import type { MenuItemDetailResponse } from "../menu.types.js";
import { buildMenuItemsRouter } from "../routes/item.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const ITEM_ID = "31e9dc29-fd80-4f86-8c09-06b6ee1ef963";
const CATEGORY_ID = "cf8547b5-aef4-4866-86ac-b39dd6c061cb";
const BASE = "/restaurants/me/menu-items";

const item: MenuItemDetailResponse = {
  id: ITEM_ID,
  categoryId: CATEGORY_ID,
  categoryName: "Mains",
  name: "Mixed Grill",
  description: null,
  basePrice: 150,
  isAvailable: true,
  isActive: true,
  preparationTime: 25,
  images: [],
  optionGroups: [],
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: "2026-12-20T10:00:00.000Z",
};

const page = { items: [], pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } };

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    list: vi.fn(async (_userId: string, _query: unknown) => page),
    createOne: vi.fn(async (_userId: string, _input: unknown) => item),
    getOne: vi.fn(async (_userId: string, _itemId: string) => item),
    updateOne: vi.fn(async (_userId: string, _itemId: string, _input: unknown) => item),
    deleteOne: vi.fn(async (_userId: string, _itemId: string) => undefined),
    setAvailability: vi.fn(async (_userId: string, itemId: string, input: { isAvailable: boolean }) => ({
      itemId,
      isAvailable: input.isAvailable,
    })),
  };
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildMenuItemsRouter(new MenuItemController(service as unknown as MenuItemsService)),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET /restaurants/me/menu-items", () => {
  it("answers 200 with the page and passes the parsed query", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}?isAvailable=false&search=%20grill%20&limit=5`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu items retrieved successfully", data: page });
    expect(service.list).toHaveBeenCalledExactlyOnceWith(USER_ID, { page: 1, limit: 5, isAvailable: false, search: "grill" });
  });

  it("answers 400 on isActive for a value that isn't true or false, and never lists", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}?isActive=yes`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["isActive"]);
    expect(service.list).not.toHaveBeenCalled();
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

describe("POST /restaurants/me/menu-items", () => {
  const body = { categoryId: CATEGORY_ID, name: "Mixed Grill", basePrice: 150 };

  it("answers 201 with the item and passes the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ ...body, name: " Mixed Grill ", restaurantId: "x" });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Menu item created successfully", data: { item } });
    expect(service.createOne).toHaveBeenCalledExactlyOnceWith(USER_ID, body);
  });

  it("answers 400 on basePrice for 3 decimals, and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ ...body, basePrice: 19.999 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["basePrice"]);
    expect(service.createOne).not.toHaveBeenCalled();
  });

  it("answers 400 on categoryId when the section isn't available", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new MenuItemCategoryNotAvailableError());

    const res = await request(app).post(BASE).set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { categoryId: "Menu category not found or not active" } });
  });

  it("answers 409 MENU_ITEM_NAME_ALREADY_EXISTS for a taken name", async () => {
    const { app, service } = setup();
    service.createOne.mockRejectedValueOnce(new MenuItemNameInUseError());

    const res = await request(app).post(BASE).set(auth).send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MENU_ITEM_NAME_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for a driver, and never creates", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).post(BASE).send(body);
    const forbidden = await request(asDriver.app).post(BASE).set(auth).send(body);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.createOne).not.toHaveBeenCalled();
    expect(asDriver.service.createOne).not.toHaveBeenCalled();
  });
});

describe("GET /restaurants/me/menu-items/:itemId", () => {
  it("answers 200 with the item and passes the id", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/${ITEM_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu item retrieved successfully", data: { item } });
    expect(service.getOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID);
  });

  it("answers 400 on itemId for an id that isn't a UUID, and never reads", async () => {
    const { app, service } = setup();

    const res = await request(app).get(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["itemId"]);
    expect(service.getOne).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_ITEM_NOT_FOUND for another restaurant's item", async () => {
    const { app, service } = setup();
    service.getOne.mockRejectedValueOnce(new MenuItemNotFoundError());

    const res = await request(app).get(`${BASE}/${ITEM_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_ITEM_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for an admin, and never reads", async () => {
    const asGuest = setup();
    const asAdmin = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.admin } });

    const unauthenticated = await request(asGuest.app).get(`${BASE}/${ITEM_ID}`);
    const forbidden = await request(asAdmin.app).get(`${BASE}/${ITEM_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.getOne).not.toHaveBeenCalled();
    expect(asAdmin.service.getOne).not.toHaveBeenCalled();
  });
});

describe("PATCH /restaurants/me/menu-items/:itemId", () => {
  it("answers 200 with the item and drops isAvailable from the body", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${ITEM_ID}`).set(auth).send({ basePrice: 9.5, isAvailable: false });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu item updated successfully", data: { item } });
    expect(service.updateOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, { basePrice: 9.5 });
  });

  it("answers 400 for an empty body, and never updates", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${ITEM_ID}`).set(auth).send({});

    expect(res.status).toBe(400);
    expect(service.updateOne).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_ITEM_NOT_FOUND for another restaurant's item", async () => {
    const { app, service } = setup();
    service.updateOne.mockRejectedValueOnce(new MenuItemNotFoundError());

    const res = await request(app).patch(`${BASE}/${ITEM_ID}`).set(auth).send({ name: "Kofta" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_ITEM_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${ITEM_ID}`).send({ name: "Kofta" });
    const forbidden = await request(asCustomer.app).patch(`${BASE}/${ITEM_ID}`).set(auth).send({ name: "Kofta" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateOne).not.toHaveBeenCalled();
    expect(asCustomer.service.updateOne).not.toHaveBeenCalled();
  });
});

describe("DELETE /restaurants/me/menu-items/:itemId", () => {
  it("answers 200 with null data and passes the id", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${ITEM_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Menu item deleted successfully", data: null });
    expect(service.deleteOne).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID);
  });

  it("answers 409 MENU_ITEM_IN_USE while a cart or order points at the item", async () => {
    const { app, service } = setup();
    service.deleteOne.mockRejectedValueOnce(new MenuItemInUseError());

    const res = await request(app).delete(`${BASE}/${ITEM_ID}`).set(auth);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("MENU_ITEM_IN_USE");
  });

  it("answers 400 on itemId for an id that isn't a UUID, and never deletes", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(service.deleteOne).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a driver, and never deletes", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).delete(`${BASE}/${ITEM_ID}`);
    const forbidden = await request(asDriver.app).delete(`${BASE}/${ITEM_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.deleteOne).not.toHaveBeenCalled();
    expect(asDriver.service.deleteOne).not.toHaveBeenCalled();
  });
});

describe("PATCH /restaurants/me/menu-items/:itemId/availability", () => {
  it("answers 200 with the item id and the new availability", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${ITEM_ID}/availability`).set(auth).send({ isAvailable: false });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Availability updated successfully",
      data: { itemId: ITEM_ID, isAvailable: false },
    });
    expect(service.setAvailability).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, { isAvailable: false });
  });

  it("answers 400 on isAvailable when it is missing, and never updates", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${ITEM_ID}/availability`).set(auth).send({ isActive: false });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["isAvailable"]);
    expect(service.setAvailability).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_ITEM_NOT_FOUND for another restaurant's item", async () => {
    const { app, service } = setup();
    service.setAvailability.mockRejectedValueOnce(new MenuItemNotFoundError());

    const res = await request(app).patch(`${BASE}/${ITEM_ID}/availability`).set(auth).send({ isAvailable: true });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_ITEM_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for a customer, and never updates", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${ITEM_ID}/availability`).send({ isAvailable: true });
    const forbidden = await request(asCustomer.app)
      .patch(`${BASE}/${ITEM_ID}/availability`)
      .set(auth)
      .send({ isAvailable: true });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.setAvailability).not.toHaveBeenCalled();
    expect(asCustomer.service.setAvailability).not.toHaveBeenCalled();
  });
});
