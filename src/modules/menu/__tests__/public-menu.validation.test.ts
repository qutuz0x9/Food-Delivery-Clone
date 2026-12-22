import { describe, expect, it } from "vitest";
import {
  publicMenuItemParamsSchema,
  publicRestaurantMenuParamsSchema,
  searchMenuItemsQuerySchema,
} from "../public-menu.validation.js";

const VALID_UUID = "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f";
const OTHER_UUID = "a7b8c9d0-e1f2-4a3b-8c9d-0e1f2a3b4c5d";

describe("publicRestaurantMenuParamsSchema", () => {
  it("accepts a valid restaurantId UUID", () => {
    const result = publicRestaurantMenuParamsSchema.safeParse({ restaurantId: VALID_UUID });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toStrictEqual({ restaurantId: VALID_UUID });
  });

  it("rejects an invalid restaurantId on restaurantId", () => {
    const result = publicRestaurantMenuParamsSchema.safeParse({ restaurantId: "not-a-uuid" });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toStrictEqual(["restaurantId"]);
  });
});

describe("publicMenuItemParamsSchema", () => {
  it("accepts a valid menuItemId UUID", () => {
    const result = publicMenuItemParamsSchema.safeParse({ menuItemId: VALID_UUID });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toStrictEqual({ menuItemId: VALID_UUID });
  });

  it("rejects an invalid menuItemId on menuItemId", () => {
    const result = publicMenuItemParamsSchema.safeParse({ menuItemId: "bad-id" });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toStrictEqual(["menuItemId"]);
  });
});

describe("searchMenuItemsQuerySchema", () => {
  it("defaults page to 1 and limit to 20 on an empty query", () => {
    const result = searchMenuItemsQuerySchema.safeParse({});

    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toStrictEqual({ page: 1, limit: 20 });
  });

  it("parses, trims, and coerces all valid filters", () => {
    const result = searchMenuItemsQuerySchema.safeParse({
      search: "  kofta  ",
      restaurantId: VALID_UUID,
      categoryId: OTHER_UUID,
      minPrice: "50.5",
      maxPrice: "300",
      page: "2",
      limit: "10",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toStrictEqual({
        search: "kofta",
        restaurantId: VALID_UUID,
        categoryId: OTHER_UUID,
        minPrice: 50.5,
        maxPrice: 300,
        page: 2,
        limit: 10,
      });
    }
  });

  it("accepts boundary values for search length, price range, and equal minPrice/maxPrice", () => {
    const result = searchMenuItemsQuerySchema.safeParse({
      search: "a".repeat(150),
      minPrice: "0",
      maxPrice: "99999999.99",
      page: "1",
      limit: "100",
    });
    const equalBounds = searchMenuItemsQuerySchema.safeParse({ minPrice: "100", maxPrice: "100" });

    expect(result.success).toBe(true);
    expect(equalBounds.success).toBe(true);
  });

  it.each([
    ["search", "   "],
    ["search", "a".repeat(151)],
    ["restaurantId", "not-a-uuid"],
    ["categoryId", "not-a-uuid"],
    ["minPrice", ""],
    ["minPrice", "abc"],
    ["minPrice", "-0.01"],
    ["minPrice", "100000000"],
    ["maxPrice", ""],
    ["maxPrice", "abc"],
    ["maxPrice", "-1"],
    ["maxPrice", "100000000"],
    ["page", "0"],
    ["limit", "0"],
    ["limit", "101"],
  ])("rejects invalid %s=%j on that field", (field, value) => {
    const result = searchMenuItemsQuerySchema.safeParse({ [field]: value });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toStrictEqual([field]);
  });

  it("rejects minPrice greater than maxPrice on maxPrice", () => {
    const result = searchMenuItemsQuerySchema.safeParse({ minPrice: "200", maxPrice: "100" });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toStrictEqual(["maxPrice"]);
  });
});
