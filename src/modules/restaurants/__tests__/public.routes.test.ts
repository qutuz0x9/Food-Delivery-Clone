import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { Page } from "../../../common/pagination.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { PublicRestaurantsController } from "../controllers/public.controller.js";
import { RestaurantNotFoundError } from "../restaurants.errors.js";
import type { RestaurantsService } from "../restaurants.service.js";
import type { PublicRestaurantDetail, PublicRestaurantSummary } from "../restaurants.types.js";
import type { PublicRestaurantListQuery } from "../restaurants.validation.js";
import { buildCuisinesRouter, buildPublicRestaurantsRouter } from "../routes/public.routes.js";

const RESTAURANT_ID = "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f";
const CITY_ID = "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21";
const cuisines = ["Burgers", "Desserts", "Grills"];

const summary: PublicRestaurantSummary = {
  id: RESTAURANT_ID,
  name: "Nile Grill House",
  description: "Authentic Egyptian grills.",
  logoUrl: null,
  coverImageUrl: null,
  minimumOrderAmount: 100,
  deliveryFee: 25,
  estimatedDeliveryTime: 35,
  ratingAverage: 4.5,
  ratingCount: 128,
  cuisines: ["Grills"],
  branches: [
    {
      id: "8c1f0a52-3b7d-4e9a-a6c4-2d5e7f9b1a30",
      label: "Ramses Branch",
      city: { id: CITY_ID, name: "Cairo", country: "Egypt" },
      street: "15 Ramses St",
      building: "Building 4",
      latitude: 30.0561,
      longitude: 31.2394,
      availabilityStatus: "open",
    },
  ],
};

const page: Page<PublicRestaurantSummary> = {
  items: [summary],
  pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
};

const detail: PublicRestaurantDetail = {
  ...summary,
  branches: [
    {
      ...summary.branches[0]!,
      operatingHours: [{ dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00", isClosed: false }],
    },
  ],
  activePromotions: [
    {
      id: "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f",
      title: "20% off",
      discountType: "percentage",
      discountValue: 20,
      startsAt: "2026-12-01T00:00:00.000Z",
      endsAt: "2026-12-31T23:59:59.000Z",
    },
  ],
  createdAt: "2026-12-17T10:00:00.000Z",
};

const setup = ({
  listPublicCuisines = vi.fn(async (): Promise<string[]> => cuisines),
  listPublic = vi.fn(async (_query: PublicRestaurantListQuery): Promise<Page<PublicRestaurantSummary>> => page),
  getPublicById = vi.fn(async (_restaurantId: string): Promise<PublicRestaurantDetail> => detail),
} = {}) => {
  const controller = new PublicRestaurantsController({
    listPublicCuisines,
    listPublic,
    getPublicById,
  } as unknown as RestaurantsService);
  const app = express();
  app.use(express.json());
  app.use("/cuisines", buildCuisinesRouter(controller));
  app.use("/restaurants", buildPublicRestaurantsRouter(controller));
  app.use(errorHandler);
  return { app, listPublicCuisines, listPublic, getPublicById };
};

describe("GET /cuisines", () => {
  it("answers 200 with the cuisines in the envelope", async () => {
    const { app } = setup();

    const res = await request(app).get("/cuisines");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Cuisines retrieved successfully",
      data: { cuisines },
    });
  });

  it("ignores unknown query parameters", async () => {
    const { app, listPublicCuisines } = setup();

    const res = await request(app).get("/cuisines").query({ page: 2, city: "Cairo" });

    expect(res.status).toBe(200);
    expect(res.body.data.cuisines).toStrictEqual(cuisines);
    expect(listPublicCuisines).toHaveBeenCalledWith();
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      listPublicCuisines: vi.fn(async (): Promise<string[]> => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:5432");
      }),
    });

    const res = await request(app).get("/cuisines");

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});

describe("GET /restaurants", () => {
  it("answers 200 with restaurants and pagination without authentication", async () => {
    const { app } = setup();

    const res = await request(app).get("/restaurants");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurants retrieved successfully",
      data: { restaurants: [summary], pagination: page.pagination },
    });
  });

  it("passes parsed query with defaults, coercion, trimming and unknown keys stripped", async () => {
    const { app, listPublic } = setup();

    await request(app).get("/restaurants").query({
      cityId: CITY_ID,
      cuisine: "  Grills ",
      search: "  nile ",
      availabilityStatus: "open",
      minRating: "4",
      maxDeliveryFee: "30",
      sort: "name_asc",
      page: "2",
      limit: "10",
      extra: "dropped",
    });

    expect(listPublic).toHaveBeenCalledExactlyOnceWith({
      cityId: CITY_ID,
      cuisine: "Grills",
      search: "nile",
      availabilityStatus: "open",
      minRating: 4,
      maxDeliveryFee: 30,
      sort: "name_asc",
      page: 2,
      limit: 10,
    });
  });

  it.each([
    ["cityId", "cairo"],
    ["availabilityStatus", "paused"],
    ["sort", "fastest"],
    ["minRating", "6"],
    ["maxDeliveryFee", "-5"],
    ["page", "abc"],
    ["limit", "101"],
  ])("answers 400 on %s=%s and never calls the service", async (field, value) => {
    const { app, listPublic } = setup();

    const res = await request(app).get("/restaurants").query({ [field]: value });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
    expect(listPublic).not.toHaveBeenCalled();
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      listPublic: vi.fn(async (): Promise<Page<PublicRestaurantSummary>> => {
        throw new Error("db exploded");
      }),
    });

    const res = await request(app).get("/restaurants");

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});

describe("GET /restaurants/:restaurantId", () => {
  it("answers 200 with restaurant details without authentication", async () => {
    const { app, getPublicById } = setup();

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}`);

    expect(res.status).toBe(200);
    expect(getPublicById).toHaveBeenCalledExactlyOnceWith(RESTAURANT_ID);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Restaurant details retrieved successfully",
      data: { restaurant: detail },
    });
  });

  it("answers 400 on an invalid UUID and never calls the service", async () => {
    const { app, getPublicById } = setup();

    const res = await request(app).get("/restaurants/not-a-uuid");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["restaurantId"]);
    expect(getPublicById).not.toHaveBeenCalled();
  });

  it("answers 404 when the restaurant is not found or not public", async () => {
    const { app } = setup({
      getPublicById: vi.fn(async (): Promise<PublicRestaurantDetail> => {
        throw new RestaurantNotFoundError();
      }),
    });

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}`);

    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Restaurant profile not found",
      error: { code: "RESTAURANT_NOT_FOUND" },
    });
  });

  it("answers 500 without details when the service fails", async () => {
    const { app } = setup({
      getPublicById: vi.fn(async (): Promise<PublicRestaurantDetail> => {
        throw new Error("db exploded");
      }),
    });

    const res = await request(app).get(`/restaurants/${RESTAURANT_ID}`);

    expect(res.status).toBe(500);
    expect(res.body).toStrictEqual({
      success: false,
      message: "An unexpected error occurred",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });
});
