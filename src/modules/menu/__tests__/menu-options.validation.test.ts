import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createOptionGroupSchema,
  createOptionValueSchema,
  optionValueParamsSchema,
  updateOptionGroupSchema,
  updateOptionValueSchema,
} from "../menu-options.validation.js";

const failedFields = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];

describe("createOptionGroupSchema", () => {
  it("trims names and keeps omitted fields omitted", () => {
    const result = createOptionGroupSchema.parse({ name: " Size ", values: [{ name: " Large " }] });

    expect(result).toStrictEqual({ name: "Size", values: [{ name: "Large" }] });
  });

  it.each([
    { minSelection: 0, maxSelection: 1 },
    { minSelection: 2, maxSelection: 2 },
    { minSelection: 1, maxSelection: 3, isRequired: true },
    { minSelection: 1 },
    { isRequired: false },
  ])("accepts the selection %j", (selection) => {
    const result = createOptionGroupSchema.safeParse({ name: "Size", ...selection });

    expect(result.success).toBe(true);
  });

  it.each([
    ["maxSelection", { minSelection: 3, maxSelection: 2 }],
    ["maxSelection", { minSelection: 2 }],
    ["maxSelection", { maxSelection: 0 }],
    ["minSelection", { minSelection: -1 }],
    ["minSelection", { isRequired: true }],
    ["minSelection", { isRequired: true, minSelection: 0, maxSelection: 2 }],
    ["minSelection", { minSelection: 1.5 }],
  ])("refuses on %s the selection %j", (field, selection) => {
    const result = createOptionGroupSchema.safeParse({ name: "Size", ...selection });

    expect(failedFields(result)).toEqual([field]);
  });

  it("refuses two values with one name in the same body", () => {
    const result = createOptionGroupSchema.safeParse({ name: "Size", values: [{ name: "Large" }, { name: "Large" }] });

    expect(failedFields(result)).toEqual(["values"]);
  });

  it.each([
    ["empty", ""],
    ["101 characters", "x".repeat(101)],
    ["an invisible character", "Si\u200bze"],
  ])("refuses a group name that is %s", (_case, name) => {
    const result = createOptionGroupSchema.safeParse({ name });

    expect(failedFields(result)).toEqual(["name"]);
  });

  it("accepts a 100-character name", () => {
    const result = createOptionGroupSchema.safeParse({ name: "x".repeat(100) });

    expect(result.success).toBe(true);
  });
});

describe("createOptionValueSchema", () => {
  it.each([0, -5, 19.99, -99_999_999.99, 99_999_999.99])("accepts the price adjustment %s", (priceAdjustment) => {
    const result = createOptionValueSchema.safeParse({ name: "Large", priceAdjustment });

    expect(result.success).toBe(true);
  });

  it.each([1.005, -0.001, 100_000_000, -100_000_000, "20"])("refuses the price adjustment %j", (priceAdjustment) => {
    const result = createOptionValueSchema.safeParse({ name: "Large", priceAdjustment });

    expect(failedFields(result)).toEqual(["priceAdjustment"]);
  });

  it.each([null, 0, 3])("accepts displayOrder %s", (displayOrder) => {
    const result = createOptionValueSchema.safeParse({ name: "Large", displayOrder });

    expect(result.success).toBe(true);
  });

  it.each([-1, 1.5])("refuses displayOrder %s", (displayOrder) => {
    const result = createOptionValueSchema.safeParse({ name: "Large", displayOrder });

    expect(failedFields(result)).toEqual(["displayOrder"]);
  });

  it("refuses a value name longer than 100 characters", () => {
    const result = createOptionValueSchema.safeParse({ name: "x".repeat(101) });

    expect(failedFields(result)).toEqual(["name"]);
  });
});

describe("updateOptionGroupSchema", () => {
  it.each([{ maxSelection: 2 }, { minSelection: 3 }, { isRequired: true }, { name: "Sizes" }])("accepts %j", (body) => {
    const result = updateOptionGroupSchema.safeParse(body);

    expect(result.success).toBe(true);
  });

  it.each([
    ["maxSelection", { minSelection: 3, maxSelection: 2 }],
    ["minSelection", { isRequired: true, minSelection: 0 }],
    ["maxSelection", { maxSelection: 0 }],
  ])("refuses on %s the body %j", (field, body) => {
    const result = updateOptionGroupSchema.safeParse(body);

    expect(failedFields(result)).toEqual([field]);
  });

  it.each([{}, { values: [] }])("refuses %j as an empty update", (body) => {
    const result = updateOptionGroupSchema.safeParse(body);

    expect(result.success).toBe(false);
  });
});

describe("updateOptionValueSchema", () => {
  it.each([{ priceAdjustment: -2.5 }, { displayOrder: null }, { name: "XL" }])("accepts %j", (body) => {
    const result = updateOptionValueSchema.safeParse(body);

    expect(result.success).toBe(true);
  });

  it("refuses an empty update", () => {
    const result = updateOptionValueSchema.safeParse({});

    expect(result.success).toBe(false);
  });
});

describe("optionValueParamsSchema", () => {
  const ids = {
    itemId: "31e9dc29-fd80-4f86-8c09-06b6ee1ef963",
    groupId: "d4e5f6a7-b8c9-4d0e-9f2a-3b4c5d6e7f8a",
    valueId: "e5f6a7b8-c9d0-4e1f-8a3b-4c5d6e7f8a9b",
  };

  it.each(["itemId", "groupId", "valueId"])("refuses a %s that is not a UUID", (field) => {
    const result = optionValueParamsSchema.safeParse({ ...ids, [field]: "abc" });

    expect(failedFields(result)).toEqual([field]);
  });
});
