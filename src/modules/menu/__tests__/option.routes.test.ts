import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { MenuOptionController } from "../controllers/option.controller.js";
import type { MenuOptionsService } from "../menu-options.service.js";
import {
  MenuItemNotFoundError,
  OptionGroupNameInUseError,
  OptionGroupNotFoundError,
  OptionInUseError,
  OptionSelectionRangeError,
  OptionValueNotFoundError,
} from "../menu.errors.js";
import type { MenuItemOptionGroupResponse, MenuItemOptionValueResponse } from "../menu.types.js";
import { buildMenuOptionsRouter } from "../routes/option.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const ITEM_ID = "31e9dc29-fd80-4f86-8c09-06b6ee1ef963";
const GROUP_ID = "d4e5f6a7-b8c9-4d0e-9f2a-3b4c5d6e7f8a";
const VALUE_ID = "e5f6a7b8-c9d0-4e1f-8a3b-4c5d6e7f8a9b";
const BASE = `/restaurants/me/menu-items/${ITEM_ID}/options`;

const optionValue: MenuItemOptionValueResponse = { id: VALUE_ID, name: "Large", priceAdjustment: 20, displayOrder: 0 };
const optionGroup: MenuItemOptionGroupResponse = {
  id: GROUP_ID,
  name: "Size",
  minSelection: 1,
  maxSelection: 1,
  isRequired: true,
  values: [optionValue],
};

const setup = ({ caller = { userId: USER_ID, role: ROLE_NAMES.restaurant } }: { caller?: AuthContext } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const service = {
    listGroups: vi.fn(async (..._args: unknown[]) => [optionGroup]),
    createGroup: vi.fn(async (..._args: unknown[]) => optionGroup),
    updateGroup: vi.fn(async (..._args: unknown[]) => optionGroup),
    deleteGroup: vi.fn(async (..._args: unknown[]) => undefined),
    createValue: vi.fn(async (..._args: unknown[]) => optionValue),
    updateValue: vi.fn(async (..._args: unknown[]) => optionValue),
    deleteValue: vi.fn(async (..._args: unknown[]) => undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/restaurants/me/menu-items/:itemId/options",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.restaurant),
    buildMenuOptionsRouter(new MenuOptionController(service as unknown as MenuOptionsService)),
  );
  app.use(errorHandler);
  return { app, service };
};

const auth = { Authorization: "Bearer access-token" };

describe("GET …/options", () => {
  it("answers 200 with the groups and passes the item id", async () => {
    const { app, service } = setup();

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Option groups retrieved successfully", data: { optionGroups: [optionGroup] } });
    expect(service.listGroups).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID);
  });

  it("answers 400 on itemId for an id that isn't a UUID, and never lists", async () => {
    const { app, service } = setup();

    const res = await request(app).get("/restaurants/me/menu-items/abc/options").set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["itemId"]);
    expect(service.listGroups).not.toHaveBeenCalled();
  });

  it("answers 404 MENU_ITEM_NOT_FOUND for another restaurant's item", async () => {
    const { app, service } = setup();
    service.listGroups.mockRejectedValueOnce(new MenuItemNotFoundError());

    const res = await request(app).get(BASE).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("MENU_ITEM_NOT_FOUND");
  });

  it("answers 401 without a token and 403 for a customer, and never lists", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).get(BASE);
    const forbidden = await request(asCustomer.app).get(BASE).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.listGroups).not.toHaveBeenCalled();
    expect(asCustomer.service.listGroups).not.toHaveBeenCalled();
  });
});

describe("POST …/options", () => {
  it("answers 201 with the group and passes the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: " Size ", minSelection: 1, isRequired: true, values: [{ name: "Large" }] });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Option group created successfully", data: { optionGroup } });
    expect(service.createGroup).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, {
      name: "Size",
      minSelection: 1,
      isRequired: true,
      values: [{ name: "Large" }],
    });
  });

  it("answers 400 on minSelection for a required group with minSelection 0, and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(BASE).set(auth).send({ name: "Size", isRequired: true, minSelection: 0 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["minSelection"]);
    expect(service.createGroup).not.toHaveBeenCalled();
  });

  it("answers 409 OPTION_GROUP_NAME_ALREADY_EXISTS for a taken name", async () => {
    const { app, service } = setup();
    service.createGroup.mockRejectedValueOnce(new OptionGroupNameInUseError());

    const res = await request(app).post(BASE).set(auth).send({ name: "Size" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("OPTION_GROUP_NAME_ALREADY_EXISTS");
  });

  it("answers 401 without a token and 403 for a driver, and never creates", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).post(BASE).send({ name: "Size" });
    const forbidden = await request(asDriver.app).post(BASE).set(auth).send({ name: "Size" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.createGroup).not.toHaveBeenCalled();
    expect(asDriver.service.createGroup).not.toHaveBeenCalled();
  });
});

describe("PATCH …/options/:groupId", () => {
  it("answers 200 with the group and passes both ids", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${GROUP_ID}`).set(auth).send({ maxSelection: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Option group updated successfully", data: { optionGroup } });
    expect(service.updateGroup).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, GROUP_ID, { maxSelection: 2 });
  });

  it("answers 400 on maxSelection when the saved row would break the selection rule", async () => {
    const { app, service } = setup();
    service.updateGroup.mockRejectedValueOnce(new OptionSelectionRangeError());

    const res = await request(app).patch(`${BASE}/${GROUP_ID}`).set(auth).send({ minSelection: 3 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["maxSelection"]);
  });

  it("answers 404 OPTION_GROUP_NOT_FOUND for a group of another item", async () => {
    const { app, service } = setup();
    service.updateGroup.mockRejectedValueOnce(new OptionGroupNotFoundError());

    const res = await request(app).patch(`${BASE}/${GROUP_ID}`).set(auth).send({ name: "Sizes" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("OPTION_GROUP_NOT_FOUND");
  });

  it("answers 400 for an empty body or a bad groupId, and never updates", async () => {
    const { app, service } = setup();

    const empty = await request(app).patch(`${BASE}/${GROUP_ID}`).set(auth).send({});
    const badId = await request(app).patch(`${BASE}/abc`).set(auth).send({ name: "Sizes" });

    expect(empty.status).toBe(400);
    expect(badId.status).toBe(400);
    expect(Object.keys(badId.body.error.fields)).toEqual(["groupId"]);
    expect(service.updateGroup).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for an admin, and never updates", async () => {
    const asGuest = setup();
    const asAdmin = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.admin } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${GROUP_ID}`).send({ name: "Sizes" });
    const forbidden = await request(asAdmin.app).patch(`${BASE}/${GROUP_ID}`).set(auth).send({ name: "Sizes" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateGroup).not.toHaveBeenCalled();
    expect(asAdmin.service.updateGroup).not.toHaveBeenCalled();
  });
});

describe("DELETE …/options/:groupId", () => {
  it("answers 200 with null data and passes both ids", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${GROUP_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Option group deleted successfully", data: null });
    expect(service.deleteGroup).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, GROUP_ID);
  });

  it("answers 409 OPTION_IN_USE while a cart or order uses the group", async () => {
    const { app, service } = setup();
    service.deleteGroup.mockRejectedValueOnce(new OptionInUseError());

    const res = await request(app).delete(`${BASE}/${GROUP_ID}`).set(auth);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("OPTION_IN_USE");
  });

  it("answers 401 without a token and 403 for a customer, and never deletes", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).delete(`${BASE}/${GROUP_ID}`);
    const forbidden = await request(asCustomer.app).delete(`${BASE}/${GROUP_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.deleteGroup).not.toHaveBeenCalled();
    expect(asCustomer.service.deleteGroup).not.toHaveBeenCalled();
  });
});

describe("POST …/options/:groupId/values", () => {
  it("answers 201 with the value and passes both ids and the parsed body", async () => {
    const { app, service } = setup();

    const res = await request(app).post(`${BASE}/${GROUP_ID}/values`).set(auth).send({ name: " Large ", priceAdjustment: -5 });

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Option created successfully", data: { optionValue } });
    expect(service.createValue).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, GROUP_ID, { name: "Large", priceAdjustment: -5 });
  });

  it("answers 400 on priceAdjustment for 3 decimals, and never creates", async () => {
    const { app, service } = setup();

    const res = await request(app).post(`${BASE}/${GROUP_ID}/values`).set(auth).send({ name: "Large", priceAdjustment: 1.005 });

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["priceAdjustment"]);
    expect(service.createValue).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a driver, and never creates", async () => {
    const asGuest = setup();
    const asDriver = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.driver } });

    const unauthenticated = await request(asGuest.app).post(`${BASE}/${GROUP_ID}/values`).send({ name: "Large" });
    const forbidden = await request(asDriver.app).post(`${BASE}/${GROUP_ID}/values`).set(auth).send({ name: "Large" });

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.createValue).not.toHaveBeenCalled();
    expect(asDriver.service.createValue).not.toHaveBeenCalled();
  });
});

describe("PATCH and DELETE …/values/:valueId", () => {
  it("PATCH answers 200 with the value and passes all three ids", async () => {
    const { app, service } = setup();

    const res = await request(app).patch(`${BASE}/${GROUP_ID}/values/${VALUE_ID}`).set(auth).send({ displayOrder: null });

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Option updated successfully", data: { optionValue } });
    expect(service.updateValue).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, GROUP_ID, VALUE_ID, { displayOrder: null });
  });

  it("DELETE answers 200 with null data and passes all three ids", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${GROUP_ID}/values/${VALUE_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Option deleted successfully", data: null });
    expect(service.deleteValue).toHaveBeenCalledExactlyOnceWith(USER_ID, ITEM_ID, GROUP_ID, VALUE_ID);
  });

  it("answers 404 OPTION_VALUE_NOT_FOUND for a value of another group", async () => {
    const { app, service } = setup();
    service.updateValue.mockRejectedValueOnce(new OptionValueNotFoundError());

    const res = await request(app).patch(`${BASE}/${GROUP_ID}/values/${VALUE_ID}`).set(auth).send({ name: "XL" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("OPTION_VALUE_NOT_FOUND");
  });

  it("answers 400 on valueId for an id that isn't a UUID, and never deletes", async () => {
    const { app, service } = setup();

    const res = await request(app).delete(`${BASE}/${GROUP_ID}/values/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["valueId"]);
    expect(service.deleteValue).not.toHaveBeenCalled();
  });

  it("answers 401 without a token and 403 for a customer on both, and calls nothing", async () => {
    const asGuest = setup();
    const asCustomer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });

    const unauthenticated = await request(asGuest.app).patch(`${BASE}/${GROUP_ID}/values/${VALUE_ID}`).send({ name: "XL" });
    const forbidden = await request(asCustomer.app).delete(`${BASE}/${GROUP_ID}/values/${VALUE_ID}`).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(asGuest.service.updateValue).not.toHaveBeenCalled();
    expect(asCustomer.service.deleteValue).not.toHaveBeenCalled();
  });
});
