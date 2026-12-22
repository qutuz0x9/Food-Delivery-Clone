import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { Page } from "../../../common/pagination.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { RestaurantNotFoundError } from "../../restaurants/restaurants.errors.js";
import { PublicMenuController } from "../controllers/public.controller.js";
import { MenuItemNotFoundError } from "../menu.errors.js";
import type {
  PublicMenuItemDetailResponse,
  PublicMenuItemSearchResultResponse,
  PublicRestaurantMenuResponse,
} from "../menu.types.js";
import type { PublicMenuService } from "../public-menu.service.js";
import type { SearchMenuItemsQuery } from "../public-menu.validation.js";
import { buildPublicMenuItemsRouter, buildPublicRestaurantMenuRouter } from "../routes/public.routes.js";

const RESTAURANT_ID = "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f";
const CATEGORY_ID = "a7b8c9d0-e1f2-4a3b-8c9d-0e1f2a3b4c5d";
const MENU_ITEM_ID = "b8c9d0e1-f2a3-4b4c-8d6e-7f8a9b0c1d2e";

const menuResponse: PublicRestaurantMenuResponse = {
  restaurantId: RESTAURANT_ID,
  categories: [
    {
      id: CATEGORY_ID,
      name: "Grills",
      displayOrder: 1,
      items: [
        {
          id: MENU_ITEM_ID,
          name: "Grilled Kofta Platter",
          description: "Served with rice.",
          basePrice: 150,
          isAvailable: true,
          preparationTime: 20,
          imageUrl: "https://cdn.example.com/1.jpg",
          categoryId: CATEGORY_ID,
          categoryName: "Grills",
        },
      ],
    },
  ],
};

const searchItem: PublicMenuItemSearchResultResponse = {
  id: MENU_ITEM_ID,
  name: "Grilled Kofta Platter",
  description: "Served with rice.",
  basePrice: 150,
  isAvailable: true,
  preparationTime: 20,
  imageUrl: "https://cdn.example.com/1.jpg",
  categoryId: CATEGORY_ID,
  categoryName: "Grills",
  restaurantId: RESTAURANT_ID,
  restaurantName: "Nile Grill House",
};

const searchPage: Page<PublicMenuItemSearchResultResponse> = {
  items: [searchItem],
  pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
};

const detailItem: PublicMenuItemDetailResponse = {
  id: MENU_ITEM_ID,
  name: "Grilled Kofta Platter",
  description: "Served with rice.",
  basePrice: 150,
  isAvailable: true,
  preparationTime: 20,
  categoryId: CATEGORY_ID,
  categoryName: "Grills",
  restaurantId: RESTAURANT_ID,
  restaurantName: "Nile Grill House",
  images: ["https://cdn.example.com/1.jpg"],
  optionGroups: [
    {
      id: "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f8a",
      name: "Toppings",
      minSelection: 0,
      maxSelection: 3,
      isRequired: false,
      values: [
        {
          id: "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8a9b",
          name: "Extra cheese",
          priceAdjustment: 15,
          displayOrder: 1,
        },
      ],
    },
  ],
};

const setup = ({
  getRestaurantMenu = vi.fn(async (_restaurantId: string): Promise<PublicRestaurantMenuResponse> => menuResponse),
  searchMenuItems = vi.fn(
    async (_query: SearchMenuItemsQuery): Promise<Page<PublicMenuItemSearchResultResponse>> => searchPage,
  ),
  getMenuItem = vi.fn(async (_menuItemId: string): Promise<PublicMenuItemDetailResponse> => detailItem),
} = {}) => {
  const controller = new PublicMenuController({
    getRestaurantMenu,
    searchMenuItems,
    getMenuItem,
  } as unknown as PublicMenuService);
  const app = express();
  app.use(express.json());
  app.use("/restaurants/:restaurantId/menu", buildPublicRestaurantMenuRouter(controller));
  app.use("/menu-items", buildPublicMenuItemsRouter(controller));
  app.use(errorHandler);
  return { app, getRestaurantMenu, searchMenuItems, getMenuItem };
};

describe("GET /restaurants/:restaurantId/menu", () => {
  it("answers 200 with the grouped menu without authentication", async () => {
    const { app, getRestaurantMenu } = setup();

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}/menu`);

    expect(res.status).toBe(200);
    expect(getRestaurantMenu).toHaveBeenCalledExactlyOnceWith(RESTAURANT_ID);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant menu retrieved successfully",
      data: menuResponse,
    });
  });

  it("answers 400 on an invalid restaurantId and never calls the service", async () => {
    const { app, getRestaurantMenu } = setup();

    const res = await request(app).get("/restaurants/not-a-uuid/menu");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["restaurantId"]);
    expect(getRestaurantMenu).not.toHaveBeenCalled();
  });

  it("answers 404 when the restaurant is not found or not visible", async () => {
    const { app } = setup({
      getRestaurantMenu: vi.fn(async (): Promise<PublicRestaurantMenuResponse> => {
        throw new RestaurantNotFoundError();
      }),
    });

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}/menu`);

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Restaurant profile not found",
      error: { code: "RESTAURANT_NOT_FOUND" },
    });
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      getRestaurantMenu: vi.fn(async (): Promise<PublicRestaurantMenuResponse> => {
        throw new Error("db exploded");
      }),
    });

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}/menu`);

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});

describe("GET /menu-items", () => {
  it("answers 200 with items and pagination without authentication", async () => {
    const { app } = setup();

    const res = await request(app).get("/menu-items");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Food items retrieved successfully",
      data: { items: [searchItem], pagination: searchPage.pagination },
    });
  });

  it("passes parsed query with defaults, coercion, trimming, and unknown keys stripped", async () => {
    const { app, searchMenuItems } = setup();

    await request(app).get("/menu-items").query({
      search: "  kofta  ",
      restaurantId: RESTAURANT_ID,
      categoryId: CATEGORY_ID,
      minPrice: "50",
      maxPrice: "300",
      page: "2",
      limit: "10",
      extra: "dropped",
    });

    expect(searchMenuItems).toHaveBeenCalledExactlyOnceWith({
      search: "kofta",
      restaurantId: RESTAURANT_ID,
      categoryId: CATEGORY_ID,
      minPrice: 50,
      maxPrice: 300,
      page: 2,
      limit: 10,
    });
  });

  it.each([
    ["restaurantId", "bad"],
    ["categoryId", "bad"],
    ["minPrice", "-1"],
    ["maxPrice", "abc"],
    ["page", "0"],
    ["limit", "101"],
  ])("answers 400 on %s=%s and never calls the service", async (field, value) => {
    const { app, searchMenuItems } = setup();

    const res = await request(app).get("/menu-items").query({ [field]: value });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
    expect(searchMenuItems).not.toHaveBeenCalled();
  });

  it("answers 400 when minPrice exceeds maxPrice and never calls the service", async () => {
    const { app, searchMenuItems } = setup();

    const res = await request(app).get("/menu-items").query({ minPrice: "300", maxPrice: "100" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["maxPrice"]);
    expect(searchMenuItems).not.toHaveBeenCalled();
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      searchMenuItems: vi.fn(async (): Promise<Page<PublicMenuItemSearchResultResponse>> => {
        throw new Error("db exploded");
      }),
    });

    const res = await request(app).get("/menu-items");

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});

describe("GET /menu-items/:menuItemId", () => {
  it("answers 200 with food item details without authentication", async () => {
    const { app, getMenuItem } = setup();

    const res = await request(app).get(`/menu-items/${MENU_ITEM_ID}`);

    expect(res.status).toBe(200);
    expect(getMenuItem).toHaveBeenCalledExactlyOnceWith(MENU_ITEM_ID);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Food item details retrieved successfully",
      data: { menuItem: detailItem },
    });
  });

  it("answers 400 on an invalid menuItemId and never calls the service", async () => {
    const { app, getMenuItem } = setup();

    const res = await request(app).get("/menu-items/not-a-uuid");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["menuItemId"]);
    expect(getMenuItem).not.toHaveBeenCalled();
  });

  it("answers 404 when the menu item is not found or not public", async () => {
    const { app } = setup({
      getMenuItem: vi.fn(async (): Promise<PublicMenuItemDetailResponse> => {
        throw new MenuItemNotFoundError();
      }),
    });

    const res = await request(app).get(`/menu-items/${MENU_ITEM_ID}`);

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Menu item not found",
      error: { code: "MENU_ITEM_NOT_FOUND" },
    });
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      getMenuItem: vi.fn(async (): Promise<PublicMenuItemDetailResponse> => {
        throw new Error("db exploded");
      }),
    });

    const res = await request(app).get(`/menu-items/${MENU_ITEM_ID}`);

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});
