import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createMenuCategorySchema,
  menuCategoryParamsSchema,
  updateMenuCategorySchema,
} from "../menu-categories.validation.js";

const failedFields = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];

describe("createMenuCategorySchema", () => {
  it("trims the name and keeps omitted fields omitted", () => {
    const result = createMenuCategorySchema.parse({ name: "  Starters  " });

    expect(result).toStrictEqual({ name: "Starters" });
  });

  it("keeps displayOrder and isActive, and drops unknown fields", () => {
    const result = createMenuCategorySchema.parse({ name: "Starters", displayOrder: 1, isActive: false, restaurantId: "x" });

    expect(result).toStrictEqual({ name: "Starters", displayOrder: 1, isActive: false });
  });

  it.each([
    ["one character", "x"],
    ["100 characters", "x".repeat(100)],
    ["100 characters after trimming", ` ${"x".repeat(100)} `],
  ])("accepts a name of %s", (_case, name) => {
    const result = createMenuCategorySchema.safeParse({ name });

    expect(result.success).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["only spaces", "   "],
    ["101 characters", "x".repeat(101)],
    ["a number", 42],
    ["an invisible character", "Star\u200bters"],
  ])("refuses a name that is %s", (_case, name) => {
    const result = createMenuCategorySchema.safeParse({ name });

    expect(failedFields(result)).toEqual(["name"]);
  });

  it.each([null, 0, -1, 2_147_483_647, -2_147_483_648])("accepts displayOrder %s", (displayOrder) => {
    const result = createMenuCategorySchema.safeParse({ name: "Starters", displayOrder });

    expect(result.success).toBe(true);
  });

  it.each([1.5, "1", 2_147_483_648, -2_147_483_649])("refuses displayOrder %j", (displayOrder) => {
    const result = createMenuCategorySchema.safeParse({ name: "Starters", displayOrder });

    expect(failedFields(result)).toEqual(["displayOrder"]);
  });

  it("refuses an isActive that isn't a boolean", () => {
    const result = createMenuCategorySchema.safeParse({ name: "Starters", isActive: "yes" });

    expect(failedFields(result)).toEqual(["isActive"]);
  });
});

describe("updateMenuCategorySchema", () => {
  it.each([{ name: "Mains" }, { displayOrder: null }, { isActive: true }])("accepts %j", (body) => {
    const result = updateMenuCategorySchema.safeParse(body);

    expect(result.success).toBe(true);
  });

  it.each([{}, { restaurantId: "x" }])("refuses %j as an empty update", (body) => {
    const result = updateMenuCategorySchema.safeParse(body);

    expect(result.success).toBe(false);
  });

  it("refuses a name longer than 100 characters", () => {
    const result = updateMenuCategorySchema.safeParse({ name: "x".repeat(101) });

    expect(failedFields(result)).toEqual(["name"]);
  });
});

describe("menuCategoryParamsSchema", () => {
  it("refuses a categoryId that is not a UUID", () => {
    const result = menuCategoryParamsSchema.safeParse({ categoryId: "abc" });

    expect(failedFields(result)).toEqual(["categoryId"]);
  });
});
