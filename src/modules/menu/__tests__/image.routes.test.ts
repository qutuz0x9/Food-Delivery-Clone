import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { MenuItemImageController } from "../controllers/image.controller.js";
import type { MenuItemImagesService } from "../menu-item-images.service.js";
import { MenuItemImageLimitReachedError, MenuItemImageNotFoundError, MenuItemNotFoundError } from "../menu.errors.js";
import type { MenuItemImageResponse } from "../menu.types.js";
import { buildMenuItemImagesRouter } from "../routes/image.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const ITEM_ID = "31e9dc29-fd80-4f86-8c09-06b6ee1ef963";
const IMAGE_ID = "cbd7cd9e-8db7-4dd1-b283-71ba565d56b4";
const MOUNT = "/restaurants/me/menu-items/:itemId/images";
const BASE = `/restaurants/me/menu-items/${ITEM_ID}/images`;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const auth = { Authorization: "Bearer access-token" };

const image: MenuItemImageResponse = { id: IMAGE_ID, imageUrl: "https://files.example.com/a.png", displayOrder: 2 };

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.restaurant },
  uploadLimiter = passThrough,
}: { caller?: AuthContext; uploadLimiter?: RequestHandler } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    addImage: vi.fn(async (..._args: unknown[]): Promise<MenuItemImageResponse> => image),
    removeImage: vi.fn(async (..._args: unknown[]): Promise<void> => undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(
    MOUNT,
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildMenuItemImagesRouter(new MenuItemImageController(service as unknown as MenuItemImagesService), uploadLimiter),
  );
  app.use(errorHandler);
  return { app, service };
};

const asDriver = { userId: USER_ID, role: ROLE_NAMES.driver };

describe("POST …/images", () => {
  it("answers 201 with the image and passes the ids, the file and displayOrder as a number", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).field("displayOrder", "2").attach("image", png, "dish.png");

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Image added successfully", data: { image } });
    expect(service.addImage).toHaveBeenCalledExactlyOnceWith(
      USER_ID,
      ITEM_ID,
      { body: png, contentType: "image/png", extension: "png" },
      2,
    );
  });

  it("passes no displayOrder when it isn't sent", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).attach("image", png, "dish.png");

    expect(res.status).toBe(201);
    expect(service.addImage.mock.calls[0]?.[3]).toBeUndefined();
  });

  it("answers 400 on displayOrder when it isn't a number, and adds nothing", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).field("displayOrder", "first").attach("image", png, "dish.png");

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["displayOrder"]);
    expect(service.addImage).not.toHaveBeenCalled();
  });

  it("answers 400 on itemId for an id that isn't a UUID, and adds nothing", async () => {
    const { app, service } = setup();

    const res = await request(app).post("/restaurants/me/menu-items/abc/images").set(auth).attach("image", png, "dish.png");

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["itemId"]);
    expect(service.addImage).not.toHaveBeenCalled();
  });

  it("answers 400 on image for a file that isn't an image, and adds nothing", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).attach("image", Buffer.from("not an image"), "dish.png");

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["image"]);
    expect(service.addImage).not.toHaveBeenCalled();
  });

  it("accepts a 5 MB image and answers 400 for one byte more", async () => {
    const { app, service } = setup();
    const atLimit = Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)]);

    const accepted = await request(app).post(BASE).set(auth).attach("image", atLimit, "dish.png");
    const refused = await request(app)
      .post(BASE)
      .set(auth)
      .attach("image", Buffer.concat([atLimit, Buffer.alloc(1)]), "dish.png");

    expect(accepted.status).toBe(201);
    expect(refused.status).toBe(400);
    expect(service.addImage).toHaveBeenCalledTimes(1);
  });

  it("answers 401 without a token and 403 for a driver, and adds nothing", async () => {
    const noToken = setup();
    const driver = setup({ caller: asDriver });

    const unauthenticated = await request(noToken.app).post(BASE).attach("image", png, "dish.png");
    const forbidden = await request(driver.app).post(BASE).set(auth).attach("image", png, "dish.png");

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(noToken.service.addImage).not.toHaveBeenCalled();
    expect(driver.service.addImage).not.toHaveBeenCalled();
  });

  it.each([
    ["not found", new MenuItemNotFoundError(), 404, "MENU_ITEM_NOT_FOUND"],
    ["limit", new MenuItemImageLimitReachedError(), 409, "MENU_ITEM_IMAGE_LIMIT_REACHED"],
  ])("answers the service's %s error", async (_name, error, status, code) => {
    const { app, service } = setup();
    service.addImage.mockRejectedValueOnce(error);

    const res = await request(app).post(BASE).set(auth).attach("image", png, "dish.png");

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("answers 429 once the caller is over the upload limit", async () => {
    const { app, service } = setup({ uploadLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }) });

    await request(app).post(BASE).set(auth).attach("image", png, "dish.png");
    const res = await request(app).post(BASE).set(auth).attach("image", png, "dish.png");

    expect(res.status).toBe(429);
    expect(service.addImage).toHaveBeenCalledTimes(1);
  });
});

describe("DELETE …/images/:imageId", () => {
  it("answers 200 with null data and passes both ids", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${IMAGE_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Image removed successfully", data: null });
    expect(service.removeImage).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, IMAGE_ID);
  });

  it("answers 400 on imageId for an id that isn't a UUID, and removes nothing", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["imageId"]);
    expect(service.removeImage).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a driver, and removes nothing", async () => {
    const noToken = setup();
    const driver = setup({ caller: asDriver });

    const unauthenticated = await request(noToken.app).delete(`${BASE}/${IMAGE_ID}`);
    const forbidden = await request(driver.app).delete(`${BASE}/${IMAGE_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(noToken.service.removeImage).not.toHaveBeenCalled();
    expect(driver.service.removeImage).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_ITEM_IMAGE_NOT_FOUND for an image of another item", async () => {
    const { app, service } = setup();
    service.removeImage.mockRejectedValueOnce(new MenuItemImageNotFoundError());

    const res = await request(app).delete(`${BASE}/${IMAGE_ID}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_ITEM_IMAGE_NOT_FOUND");
  });
});
