import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { MenuItemNotFoundError } from "../../menu/menu.errors.js";
import { CartController } from "../cart.controller.js";
import { CartRestaurantConflictError } from "../cart.errors.js";
import { buildCartRouter } from "../cart.routes.js";
import type { CartService } from "../cart.service.js";
import type { CartResponse } from "../cart.types.js";
import type { AddCartItemInput, UpdateCartItemInput } from "../cart.validation.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const ITEM_ID = "31e9dc29-fd80-5f86-8c09-06b6ee1ef963";

const cartResponse: CartResponse = {
  id: "84c74967-41e7-5a32-a5ed-9506bf92a459",
  restaurant: { id: "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f", name: "Nile Grill House" },
  items: [],
  itemCount: 0,
  subtotal: 0,
  updatedAt: null,
};

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = (
  caller: AuthContext = { userId: USER_ID, role: ROLE_NAMES.customer },
  addItemLimiter: RequestHandler = passThrough,
  changeLimiter: RequestHandler = passThrough,
) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const getCart = vi.fn(async (_userId: string): Promise<CartResponse | null> => null);
  const addItem = vi.fn(async (_userId: string, _input: AddCartItemInput): Promise<CartResponse> => cartResponse);
  const updateItem = vi.fn(async (_userId: string, _itemId: string, _input: UpdateCartItemInput) => cartResponse);
  const removeItem = vi.fn(async (_userId: string, _itemId: string): Promise<CartResponse | null> => null);
  const clearCart = vi.fn(async (_userId: string): Promise<void> => undefined);
  const service = { getCart, addItem, updateItem, removeItem, clearCart } as unknown as CartService;
  const app = express();
  app.use(express.json());
  app.use(
    "/cart",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.customer),
    buildCartRouter(new CartController(service), addItemLimiter, changeLimiter),
  );
  app.use(errorHandler);
  return { app, getCart, addItem, updateItem, removeItem, clearCart };
};

const post = (app: express.Express, body: object) =>
  request(app).post("/cart/items").set("Authorization", "Bearer access-token").send(body);

describe("GET /cart", () => {
  it("answers 200 with null when the caller has no cart", async () => {
    const { app, getCart } = setup();

    const res = await request(app).get("/cart").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cart retrieved successfully", data: { cart: null } });
    expect(getCart).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it("answers 401 without a token and never reads the cart", async () => {
    const { app, getCart } = setup();

    const res = await request(app).get("/cart");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_ACCESS_TOKEN");
    expect(getCart).not.toHaveBeenCalled();
  });

  it("answers 403 for a driver and never reads the cart", async () => {
    const { app, getCart } = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    const res = await request(app).get("/cart").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(getCart).not.toHaveBeenCalled();
  });
});

describe("POST /cart/items", () => {
  it("answers 201 with the whole cart and passes the parsed body", async () => {
    const { app, addItem } = setup();

    const res = await post(app, { menuItemId: ITEM_ID, unitPrice: 0.01 });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Item added to cart", data: { cart: cartResponse } });
    expect(addItem).toHaveBeenCalledExactlyOnceWith(USER_ID, {
      menuItemId: ITEM_ID,
      quantity: 1,
      specialInstructions: null,
      options: [],
      replaceCart: false,
    });
  });

  it("answers 400 on the quantity field and adds nothing", async () => {
    const { app, addItem } = setup();

    const res = await post(app, { menuItemId: ITEM_ID, quantity: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toStrictEqual({
      code: "VALIDATION_ERROR",
      fields: { quantity: "Quantity must be at least 1" },
    });
    expect(addItem).not.toHaveBeenCalled();
  });

  it.each([
    [new CartRestaurantConflictError(), 409, "CART_RESTAURANT_CONFLICT"],
    [new MenuItemNotFoundError(), 404, "MENU_ITEM_NOT_FOUND"],
  ])("answers with the service's error %s", async (error, status, code) => {
    const { app, addItem } = setup();
    addItem.mockRejectedValueOnce(error);

    const res = await post(app, { menuItemId: ITEM_ID });

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 401 without a token and adds nothing", async () => {
    const { app, addItem } = setup();

    const res = await request(app).post("/cart/items").send({ menuItemId: ITEM_ID });

    expect(res.status).toBe(401);
    expect(addItem).not.toHaveBeenCalled();
  });

  it("answers 403 for a restaurant and adds nothing", async () => {
    const { app, addItem } = setup({ userId: USER_ID, role: ROLE_NAMES.restaurant });

    const res = await post(app, { menuItemId: ITEM_ID });

    expect(res.status).toBe(403);
    expect(addItem).not.toHaveBeenCalled();
  });

  it("answers 429 over the limit and adds nothing more", async () => {
    const { app, addItem } = setup(undefined, createRateLimiter({ windowMs: 60_000, limit: 1 }));
    await post(app, { menuItemId: ITEM_ID });

    const res = await post(app, { menuItemId: ITEM_ID });

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(addItem).toHaveBeenCalledOnce();
  });
});

const LINE_ID = "502199a9-304a-553b-ad69-1bf2baa4391e";

const patch = (app: express.Express, itemId: string, body: object) =>
  request(app).patch(`/cart/items/${itemId}`).set("Authorization", "Bearer access-token").send(body);

describe("PATCH /cart/items/:itemId", () => {
  it("answers 200 with the cart and passes only the sent fields", async () => {
    const { app, updateItem } = setup();

    const res = await patch(app, LINE_ID.toUpperCase(), { quantity: 3, unitPrice: 0.01 });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cart item updated", data: { cart: cartResponse } });
    expect(updateItem).toHaveBeenCalledExactlyOnceWith(USER_ID, LINE_ID, { quantity: 3 });
  });

  it.each([
    ["an empty body", LINE_ID, {}],
    ["a quantity of 0", LINE_ID, { quantity: 0 }],
    ["an id that is not a UUID", "not-a-uuid", { quantity: 1 }],
  ])("answers 400 for %s and changes nothing", async (_case, itemId, body) => {
    const { app, updateItem } = setup();

    const res = await patch(app, itemId, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(updateItem).not.toHaveBeenCalled();
  });
});

describe("DELETE cart routes", () => {
  it("answers 200 with null after removing the last line", async () => {
    const { app, removeItem } = setup();

    const res = await request(app).delete(`/cart/items/${LINE_ID}`).set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Item removed from cart", data: { cart: null } });
    expect(removeItem).toHaveBeenCalledExactlyOnceWith(USER_ID, LINE_ID);
  });

  it("answers 200 after clearing the cart", async () => {
    const { app, clearCart } = setup();

    const res = await request(app).delete("/cart").set("Authorization", "Bearer access-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Cart cleared", data: null });
    expect(clearCart).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });

  it.each([`/cart/items/${LINE_ID}`, "/cart"])("answers 401 and 403 on DELETE %s", async (path) => {
    const anonymous = setup();
    const driver = setup({ userId: USER_ID, role: ROLE_NAMES.driver });

    expect((await request(anonymous.app).delete(path)).status).toBe(401);
    expect((await request(driver.app).delete(path).set("Authorization", "Bearer access-token")).status).toBe(403);
    expect(driver.removeItem).not.toHaveBeenCalled();
    expect(driver.clearCart).not.toHaveBeenCalled();
  });

  it("shares one limit between the change and remove routes", async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, limit: 1 });
    const { app, removeItem, clearCart } = setup(undefined, passThrough, limiter);
    await patch(app, LINE_ID, { quantity: 1 });

    const res = await request(app).delete(`/cart/items/${LINE_ID}`).set("Authorization", "Bearer access-token");
    const cleared = await request(app).delete("/cart").set("Authorization", "Bearer access-token");

    expect([res.status, cleared.status]).toStrictEqual([429, 429]);
    expect(removeItem).not.toHaveBeenCalled();
    expect(clearCart).not.toHaveBeenCalled();
  });
});
