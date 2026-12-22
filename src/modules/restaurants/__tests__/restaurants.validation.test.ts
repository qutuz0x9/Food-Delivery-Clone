import { describe, expect, it } from "vitest";
import {
  adminRestaurantListQuerySchema,
  publicRestaurantListQuerySchema,
  restaurantParamsSchema,
  updateRestaurantProfileSchema,
} from "../restaurants.validation.js";

const failedFields = (body: unknown): string[] => {
  const result = updateRestaurantProfileSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("updateRestaurantProfileSchema", () => {
  it("accepts every field at once", () => {
    const body = {
      name: "Nile Grill House",
      description: "Grills.",
      email: "new@nilegrill.example.com",
      phoneNumber: "+201009876543",
      minimumOrderAmount: 120,
      deliveryFee: 30.5,
      estimatedDeliveryTime: 40,
      currentPassword: "Secret123!",
    };

    expect(updateRestaurantProfileSchema.parse(body)).toStrictEqual(body);
  });

  it.each([
    ["name", "Grill"],
    ["description", null],
    ["minimumOrderAmount", 0],
    ["deliveryFee", 0],
    ["estimatedDeliveryTime", 0],
  ])("accepts %s alone", (field, value) => {
    expect(failedFields({ [field]: value })).toEqual([]);
  });

  it("trims the text fields and keeps the email's case", () => {
    const result = updateRestaurantProfileSchema.parse({
      name: " Nile Grill ",
      description: " Grills. ",
      email: " New@NileGrill.example.com ",
      phoneNumber: " +201009876543 ",
      currentPassword: "Secret123!",
    });

    expect(result).toStrictEqual({
      name: "Nile Grill",
      description: "Grills.",
      email: "New@NileGrill.example.com",
      phoneNumber: "+201009876543",
      currentPassword: "Secret123!",
    });
  });

  it("rejects an empty body", () => {
    expect(failedFields({})).toEqual([""]);
  });

  it("strips status, rating, image and owner fields, so a body with only them is empty", () => {
    const body = {
      status: "approved",
      ratingAverage: 5,
      ratingCount: 1000,
      logoUrl: "https://example.com/logo.png",
      coverImageUrl: "https://example.com/cover.png",
      userId: "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f",
    };

    expect(failedFields(body)).toEqual([""]);
    expect(updateRestaurantProfileSchema.parse({ ...body, name: "Grill" })).toStrictEqual({ name: "Grill" });
  });

  it("rejects a body with only the current password", () => {
    expect(failedFields({ currentPassword: "Secret123!" })).toEqual([""]);
  });

  it.each(["email", "phoneNumber"])("asks for the current password when %s is sent", (field) => {
    const value = field === "email" ? "new@example.com" : "+201009876543";

    expect(failedFields({ [field]: value })).toEqual(["currentPassword"]);
    expect(failedFields({ [field]: value, currentPassword: "Secret123!" })).toEqual([]);
  });

  it.each([
    ["name", 150],
    ["description", 1000],
  ])("accepts %s at %i characters and rejects one more", (field, max) => {
    expect(failedFields({ [field]: "a".repeat(max) })).toEqual([]);
    expect(failedFields({ [field]: "a".repeat(max + 1) })).toEqual([field]);
  });

  it.each(["name", "description"])("rejects %s when blank after trimming or with an invisible character", (field) => {
    expect(failedFields({ [field]: "   " })).toEqual([field]);
    expect(failedFields({ [field]: "Nile\u202EGrill" })).toEqual([field]);
  });

  it("rejects a null name, because only the description can be cleared", () => {
    expect(failedFields({ name: null })).toEqual(["name"]);
  });

  it("rejects an invalid email, phone number or a current password over 128 characters", () => {
    expect(failedFields({ email: "not-an-email", currentPassword: "x" })).toEqual(["email"]);
    expect(failedFields({ phoneNumber: "01001234567", currentPassword: "x" })).toEqual(["phoneNumber"]);
    expect(failedFields({ name: "Grill", currentPassword: "a".repeat(129) })).toEqual(["currentPassword"]);
  });

  it.each(["minimumOrderAmount", "deliveryFee"])(
    "accepts %s from 0 to 99999999.99 with 2 decimals and rejects the values around them",
    (field) => {
      expect(failedFields({ [field]: 0 })).toEqual([]);
      expect(failedFields({ [field]: 19.99 })).toEqual([]);
      expect(failedFields({ [field]: 99_999_999.99 })).toEqual([]);
      expect(failedFields({ [field]: -0.01 })).toEqual([field]);
      expect(failedFields({ [field]: 100_000_000 })).toEqual([field]);
      expect(failedFields({ [field]: 19.999 })).toEqual([field]);
      expect(failedFields({ [field]: "120" })).toEqual([field]);
    },
  );

  it("accepts a whole estimated delivery time from 0 up to the int range and rejects the rest", () => {
    expect(failedFields({ estimatedDeliveryTime: 2_147_483_647 })).toEqual([]);
    expect(failedFields({ estimatedDeliveryTime: -1 })).toEqual(["estimatedDeliveryTime"]);
    expect(failedFields({ estimatedDeliveryTime: 2_147_483_648 })).toEqual(["estimatedDeliveryTime"]);
    expect(failedFields({ estimatedDeliveryTime: 30.5 })).toEqual(["estimatedDeliveryTime"]);
    expect(failedFields({ estimatedDeliveryTime: null })).toEqual(["estimatedDeliveryTime"]);
  });
});

const queryFields = (query: unknown): string[] => {
  const result = adminRestaurantListQuerySchema.safeParse(query);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("adminRestaurantListQuerySchema", () => {
  it("defaults the page and limit, trims the search and drops unknown keys", () => {
    expect(adminRestaurantListQuerySchema.parse({ search: "  nile  ", sort: "name" })).toStrictEqual({
      page: 1,
      limit: 20,
      search: "nile",
    });
  });

  it.each(["pending", "approved", "rejected"])("accepts status %s", (status) => {
    expect(queryFields({ status })).toEqual([]);
  });

  it.each(["active", "inactive", "locked", "suspended"])("accepts accountStatus %s", (accountStatus) => {
    expect(queryFields({ accountStatus })).toEqual([]);
  });

  it.each([
    ["status", "deleted"],
    ["accountStatus", "banned"],
    ["cityId", "cairo"],
    ["page", "abc"],
    ["limit", "1000"],
  ])("rejects %s=%s", (field, value) => {
    expect(queryFields({ [field]: value })).toEqual([field]);
  });

  it("accepts a 100-character search and rejects 101 characters or only spaces", () => {
    expect(queryFields({ search: "a".repeat(100) })).toEqual([]);
    expect(queryFields({ search: "a".repeat(101) })).toEqual(["search"]);
    expect(queryFields({ search: "   " })).toEqual(["search"]);
  });

  it("rejects a repeated query key, which Express turns into an array", () => {
    expect(queryFields({ status: ["pending", "approved"] })).toEqual(["status"]);
  });
});

describe("restaurantParamsSchema", () => {
  it("accepts a UUID and rejects anything else", () => {
    expect(restaurantParamsSchema.safeParse({ restaurantId: "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f" }).success).toBe(true);
    expect(restaurantParamsSchema.safeParse({ restaurantId: "42" }).success).toBe(false);
  });
});

const publicQueryFields = (query: unknown): string[] => {
  const result = publicRestaurantListQuerySchema.safeParse(query);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("publicRestaurantListQuerySchema", () => {
  it("defaults page, limit and sort, trims text, coerces numbers and drops unknown keys", () => {
    expect(
      publicRestaurantListQuerySchema.parse({
        search: "  nile  ",
        cuisine: "  Grills  ",
        minRating: "4.5",
        maxDeliveryFee: "25.5",
        unknownKey: "ignored",
      }),
    ).toStrictEqual({
      page: 1,
      limit: 20,
      sort: "rating_desc",
      search: "nile",
      cuisine: "Grills",
      minRating: 4.5,
      maxDeliveryFee: 25.5,
    });
  });

  it("fills defaults on an empty query", () => {
    expect(publicRestaurantListQuerySchema.parse({})).toStrictEqual({
      page: 1,
      limit: 20,
      sort: "rating_desc",
    });
  });

  it.each(["open", "closed", "busy"])("accepts availabilityStatus %s", (availabilityStatus) => {
    expect(publicQueryFields({ availabilityStatus })).toEqual([]);
  });

  it.each(["rating_desc", "delivery_time_asc", "delivery_fee_asc", "name_asc"])("accepts sort %s", (sort) => {
    expect(publicQueryFields({ sort })).toEqual([]);
  });

  it("accepts boundary values for minRating, maxDeliveryFee, search and cuisine", () => {
    expect(publicQueryFields({ minRating: "0", maxDeliveryFee: "0" })).toEqual([]);
    expect(publicQueryFields({ minRating: "5", maxDeliveryFee: "99999999.99" })).toEqual([]);
    expect(publicQueryFields({ search: "a".repeat(150), cuisine: "b".repeat(150) })).toEqual([]);
  });

  it.each([
    ["cityId", "cairo"],
    ["availabilityStatus", "paused"],
    ["sort", "newest"],
    ["minRating", "-0.1"],
    ["minRating", "5.1"],
    ["minRating", "abc"],
    ["minRating", ""],
    ["maxDeliveryFee", "-1"],
    ["maxDeliveryFee", "100000000"],
    ["maxDeliveryFee", "abc"],
    ["maxDeliveryFee", "   "],
    ["search", "   "],
    ["search", "a".repeat(151)],
    ["cuisine", "   "],
    ["cuisine", "b".repeat(151)],
    ["page", "0"],
    ["limit", "101"],
  ])("rejects %s=%s", (field, value) => {
    expect(publicQueryFields({ [field]: value })).toEqual([field]);
  });

  it("rejects repeated query parameters that Express turns into arrays", () => {
    expect(publicQueryFields({ sort: ["name_asc", "rating_desc"] })).toEqual(["sort"]);
  });
});
