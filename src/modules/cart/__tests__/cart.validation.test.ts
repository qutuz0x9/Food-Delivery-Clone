import { describe, expect, it } from "vitest";
import { addCartItemSchema, updateCartItemSchema } from "../cart.validation.js";

const ITEM_ID = "31e9dc29-fd80-5f86-8c09-06b6ee1ef963";
const GROUP_ID = "56658202-efc2-556c-97f7-bd7b0ad03a99";
const VALUE_ID = "205313e7-080a-56ba-ae8f-17b29d6058cb";

const choice = { optionGroupId: GROUP_ID, optionValueId: VALUE_ID };

const failedFields = (body: unknown): string[] => {
  const result = addCartItemSchema.safeParse(body);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
};

describe("addCartItemSchema", () => {
  it("fills the defaults of a minimal body", () => {
    expect(addCartItemSchema.parse({ menuItemId: ITEM_ID })).toStrictEqual({
      menuItemId: ITEM_ID,
      quantity: 1,
      specialInstructions: null,
      options: [],
      replaceCart: false,
    });
  });

  it("strips the price, customer and restaurant a client sends", () => {
    const parsed = addCartItemSchema.parse({
      menuItemId: ITEM_ID,
      unitPrice: 0.01,
      customerId: GROUP_ID,
      restaurantId: GROUP_ID,
    });

    expect(Object.keys(parsed)).not.toContain("unitPrice");
    expect(Object.keys(parsed)).not.toContain("customerId");
    expect(Object.keys(parsed)).not.toContain("restaurantId");
  });

  it("lowercases every id", () => {
    const parsed = addCartItemSchema.parse({
      menuItemId: ITEM_ID.toUpperCase(),
      options: [{ optionGroupId: GROUP_ID.toUpperCase(), optionValueId: VALUE_ID.toUpperCase() }],
    });

    expect(parsed.menuItemId).toBe(ITEM_ID);
    expect(parsed.options).toStrictEqual([choice]);
  });

  it.each([1, 99])("accepts a quantity of %s", (quantity) => {
    expect(failedFields({ menuItemId: ITEM_ID, quantity })).toStrictEqual([]);
  });

  it.each([0, 100, 1.5, "2"])("rejects a quantity of %s", (quantity) => {
    expect(failedFields({ menuItemId: ITEM_ID, quantity })).toStrictEqual(["quantity"]);
  });

  it.each([
    ["trims a note", "  No onions  ", "No onions"],
    ["turns a blank note into null", "   ", null],
    ["keeps null", null, null],
  ])("%s", (_name, specialInstructions, expected) => {
    expect(addCartItemSchema.parse({ menuItemId: ITEM_ID, specialInstructions }).specialInstructions).toBe(expected);
  });

  it("accepts a note of 500 characters", () => {
    expect(failedFields({ menuItemId: ITEM_ID, specialInstructions: "a".repeat(500) })).toStrictEqual([]);
  });

  it.each([
    ["501 characters", "a".repeat(501)],
    ["a line break", "No\nonions"],
    ["an invisible character", "No​onions"],
  ])("rejects a note with %s", (_name, specialInstructions) => {
    expect(failedFields({ menuItemId: ITEM_ID, specialInstructions })).toStrictEqual(["specialInstructions"]);
  });

  it.each([undefined, "not-a-uuid"])("rejects a menu item id of %s", (menuItemId) => {
    expect(failedFields({ menuItemId })).toStrictEqual(["menuItemId"]);
  });

  it("rejects an option value that is not a UUID", () => {
    expect(failedFields({ menuItemId: ITEM_ID, options: [{ ...choice, optionValueId: "large" }] })).toStrictEqual([
      "options.0.optionValueId",
    ]);
  });

  it("rejects the same option value twice, in any letter case", () => {
    const options = [choice, { ...choice, optionValueId: VALUE_ID.toUpperCase() }];

    expect(failedFields({ menuItemId: ITEM_ID, options })).toStrictEqual(["options"]);
  });

  it("rejects more than 50 options", () => {
    const options = Array.from({ length: 51 }, (_unused, index) => ({
      optionGroupId: GROUP_ID,
      optionValueId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    }));

    expect(failedFields({ menuItemId: ITEM_ID, options })).toStrictEqual(["options"]);
  });

  it("rejects a replaceCart that is not a boolean", () => {
    expect(failedFields({ menuItemId: ITEM_ID, replaceCart: "true" })).toStrictEqual(["replaceCart"]);
  });
});

describe("updateCartItemSchema", () => {
  it.each([
    [{ quantity: 3 }, { quantity: 3 }],
    [{ specialInstructions: null }, { specialInstructions: null }],
    [{ specialInstructions: "   " }, { specialInstructions: null }],
    [{ options: [] }, { options: [] }],
    [{ quantity: 99, menuItemId: "other", replaceCart: true }, { quantity: 99 }],
  ])("keeps only what was sent in %j", (body, expected) => {
    expect(updateCartItemSchema.parse(body)).toStrictEqual(expected);
  });

  it.each([
    {},
    { unitPrice: 1 },
    { quantity: 0 },
    { quantity: 100 },
    { quantity: null },
    { specialInstructions: "a".repeat(501) },
    { options: null },
  ])("rejects %j", (body) => {
    expect(updateCartItemSchema.safeParse(body).success).toBe(false);
  });
});
