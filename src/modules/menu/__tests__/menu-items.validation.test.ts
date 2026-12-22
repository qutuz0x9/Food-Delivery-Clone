import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  addMenuItemImageSchema,
  createMenuItemSchema,
  listMenuItemsQuerySchema,
  menuItemAvailabilitySchema,
  menuItemImageParamsSchema,
  menuItemParamsSchema,
  updateMenuItemSchema,
} from "../menu-items.validation.js";

const CATEGORY_ID = "cf8547b5-aef4-4866-86ac-b39dd6c061cb";

const validItem = { categoryId: CATEGORY_ID, name: "Mixed Grill", basePrice: 150 };

const failedFields = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];

describe("createMenuItemSchema", () => {
  it("trims the text and keeps omitted fields omitted", () => {
    const result = createMenuItemSchema.parse({ ...validItem, name: "  Mixed Grill  ", description: " Rice. " });

    expect(result).toStrictEqual({ ...validItem, description: "Rice." });
  });

  it("drops unknown fields such as restaurantId", () => {
    const result = createMenuItemSchema.parse({ ...validItem, restaurantId: "someone-else" });

    expect(result).toStrictEqual(validItem);
  });

  it.each([0, 0.01, 19.99, 99_999_999.99])("accepts the price %s", (basePrice) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, basePrice });

    expect(result.success).toBe(true);
  });

  it.each([-0.01, 19.999, 0.001, 0.1 + 0.2, 100_000_000, "150", Number.NaN])("refuses the price %s", (basePrice) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, basePrice });

    expect(failedFields(result)).toEqual(["basePrice"]);
  });

  it.each([
    ["empty", ""],
    ["151 characters", "x".repeat(151)],
    ["an invisible character", "Mixed\u200bGrill"],
  ])("refuses a name that is %s", (_case, name) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, name });

    expect(failedFields(result)).toEqual(["name"]);
  });

  it("accepts a 150-character name and a 1000-character description", () => {
    const result = createMenuItemSchema.safeParse({ ...validItem, name: "x".repeat(150), description: "d".repeat(1000) });

    expect(result.success).toBe(true);
  });

  it("refuses a description longer than 1000 characters", () => {
    const result = createMenuItemSchema.safeParse({ ...validItem, description: "d".repeat(1001) });

    expect(failedFields(result)).toEqual(["description"]);
  });

  it.each([null, 0, 25])("accepts preparationTime %s", (preparationTime) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, preparationTime });

    expect(result.success).toBe(true);
  });

  it.each([-1, 2.5, "25"])("refuses preparationTime %j", (preparationTime) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, preparationTime });

    expect(failedFields(result)).toEqual(["preparationTime"]);
  });

  it("names every missing required field", () => {
    const result = createMenuItemSchema.safeParse({});

    expect(failedFields(result).sort()).toEqual(["basePrice", "categoryId", "name"]);
  });

  it.each(["isAvailable", "isActive"])("refuses %s that isn't a boolean", (field) => {
    const result = createMenuItemSchema.safeParse({ ...validItem, [field]: "yes" });

    expect(failedFields(result)).toEqual([field]);
  });
});

describe("updateMenuItemSchema", () => {
  it.each([{ basePrice: 9.5 }, { description: null }, { isActive: false }, { categoryId: CATEGORY_ID }])(
    "accepts %j",
    (body) => {
      const result = updateMenuItemSchema.safeParse(body);

      expect(result.success).toBe(true);
    },
  );

  it.each([{}, { restaurantId: "x" }])("refuses %j as an empty update", (body) => {
    const result = updateMenuItemSchema.safeParse(body);

    expect(result.success).toBe(false);
  });

  it("drops isAvailable, which only the availability route changes", () => {
    const result = updateMenuItemSchema.parse({ name: "Kofta", isAvailable: false });

    expect(result).toStrictEqual({ name: "Kofta" });
  });

  it("refuses a price with 3 decimals", () => {
    const result = updateMenuItemSchema.safeParse({ basePrice: 1.005 });

    expect(failedFields(result)).toEqual(["basePrice"]);
  });
});

describe("menuItemAvailabilitySchema", () => {
  it.each([true, false])("accepts isAvailable %s", (isAvailable) => {
    const result = menuItemAvailabilitySchema.safeParse({ isAvailable });

    expect(result.success).toBe(true);
  });

  it.each([{}, { isAvailable: "yes" }, { isAvailable: null }])("refuses %j", (body) => {
    const result = menuItemAvailabilitySchema.safeParse(body);

    expect(failedFields(result)).toEqual(["isAvailable"]);
  });
});

describe("listMenuItemsQuerySchema", () => {
  it("defaults page and limit and turns the boolean text into booleans", () => {
    const result = listMenuItemsQuerySchema.parse({ isAvailable: "false", isActive: "true", search: " grill " });

    expect(result).toStrictEqual({ page: 1, limit: 20, isAvailable: false, isActive: true, search: "grill" });
  });

  it.each([
    ["isAvailable", { isAvailable: "yes" }],
    ["isActive", { isActive: "1" }],
    ["categoryId", { categoryId: "abc" }],
    ["limit", { limit: "101" }],
    ["limit", { limit: "0" }],
    ["page", { page: "0" }],
    ["search", { search: "   " }],
  ])("refuses a bad %s", (field, query) => {
    const result = listMenuItemsQuerySchema.safeParse(query);

    expect(failedFields(result)).toEqual([field]);
  });

  it("accepts limit 100", () => {
    const result = listMenuItemsQuerySchema.safeParse({ limit: "100" });

    expect(result.success).toBe(true);
  });
});

describe("menuItemParamsSchema", () => {
  it("refuses an itemId that is not a UUID", () => {
    const result = menuItemParamsSchema.safeParse({ itemId: "abc" });

    expect(failedFields(result)).toEqual(["itemId"]);
  });
});

describe("menuItemImageParamsSchema", () => {
  it("refuses an itemId and an imageId that are not UUIDs", () => {
    const result = menuItemImageParamsSchema.safeParse({ itemId: "abc", imageId: "def" });

    expect(failedFields(result)).toEqual(["itemId", "imageId"]);
  });
});

describe("addMenuItemImageSchema", () => {
  it.each([
    ["0", 0],
    ["7", 7],
    ["1000", 1000],
  ])("turns the text %s into a number", (text, expected) => {
    expect(addMenuItemImageSchema.parse({ displayOrder: text })).toStrictEqual({ displayOrder: expected });
  });

  it("keeps a missing displayOrder missing and drops unknown fields", () => {
    expect(addMenuItemImageSchema.parse({ imageUrl: "https://example.com/a.png" })).toStrictEqual({});
  });

  it.each(["1001", "-1", "1.5", "", " ", "1e2", "first", "99999", ["1", "2"]])("refuses %j", (displayOrder) => {
    const result = addMenuItemImageSchema.safeParse({ displayOrder });

    expect(failedFields(result)).toEqual(["displayOrder"]);
  });
});
