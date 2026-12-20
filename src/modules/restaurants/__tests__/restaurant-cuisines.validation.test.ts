import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { createCuisineSchema, cuisineParamsSchema, updateCuisineSchema } from "../restaurant-cuisines.validation.js";

const failedFields = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];

describe("createCuisineSchema", () => {
  it("trims the name and keeps an omitted isActive omitted", () => {
    const result = createCuisineSchema.parse({ name: "  Grills  " });

    expect(result).toStrictEqual({ name: "Grills" });
  });

  it("accepts isActive false and drops unknown fields", () => {
    const result = createCuisineSchema.parse({ name: "Grills", isActive: false, restaurantId: "other" });

    expect(result).toStrictEqual({ name: "Grills", isActive: false });
  });

  it.each([
    ["one character", "x"],
    ["150 characters", "x".repeat(150)],
    ["150 characters after trimming", ` ${"x".repeat(150)} `],
  ])("accepts a name of %s", (_case, name) => {
    const result = createCuisineSchema.safeParse({ name });

    expect(result.success).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["only spaces", "   "],
    ["151 characters", "x".repeat(151)],
    ["a number", 42],
    ["an invisible character", "Gri\u200bls"],
  ])("refuses a name that is %s", (_case, name) => {
    const result = createCuisineSchema.safeParse({ name });

    expect(failedFields(result)).toEqual(["name"]);
  });

  it("refuses an isActive that isn't a boolean", () => {
    const result = createCuisineSchema.safeParse({ name: "Grills", isActive: "yes" });

    expect(failedFields(result)).toEqual(["isActive"]);
  });
});

describe("updateCuisineSchema", () => {
  it.each([{ name: "Grilled meats" }, { isActive: false }, { name: "Grilled meats", isActive: true }])(
    "accepts %j",
    (body) => {
      const result = updateCuisineSchema.safeParse(body);

      expect(result.success).toBe(true);
    },
  );

  it("refuses an empty body", () => {
    const result = updateCuisineSchema.safeParse({});

    expect(result.success).toBe(false);
  });

  it("refuses a body with only unknown fields", () => {
    const result = updateCuisineSchema.safeParse({ restaurantId: "other" });

    expect(result.success).toBe(false);
  });

  it("refuses a name longer than 150 characters", () => {
    const result = updateCuisineSchema.safeParse({ name: "x".repeat(151) });

    expect(failedFields(result)).toEqual(["name"]);
  });
});

describe("cuisineParamsSchema", () => {
  it("refuses a cuisineId that is not a UUID", () => {
    const result = cuisineParamsSchema.safeParse({ cuisineId: "abc" });

    expect(failedFields(result)).toEqual(["cuisineId"]);
  });
});
