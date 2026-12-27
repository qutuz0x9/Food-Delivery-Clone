import { describe, expect, it } from "vitest";
import { findIdenticalLine, fromCents, toCents, unitPriceInCents } from "../cart-pricing.js";
import { CartOptionsError, MenuItemUnavailableError } from "../cart.errors.js";

const value = (id: string, priceAdjustment: number) => ({ id, name: id, priceAdjustment, displayOrder: 0 });

const dish = (basePrice = 150) => ({
  basePrice,
  optionGroups: [
    {
      id: "size",
      name: "Size",
      minSelection: 1,
      maxSelection: 1,
      isRequired: true,
      values: [value("regular", 0), value("large", 20), value("tiny", -200)],
    },
    {
      id: "extras",
      name: "Extras",
      minSelection: 0,
      maxSelection: 2,
      isRequired: false,
      values: [value("cheese", 0.1), value("sauce", 0.2), value("bread", 5)],
    },
  ],
});

const choose = (optionGroupId: string, optionValueId: string) => ({ optionGroupId, optionValueId });

describe("unitPriceInCents", () => {
  it("adds every chosen adjustment to the base price", () => {
    expect(unitPriceInCents(dish(), [choose("size", "large"), choose("extras", "bread")])).toBe(17_500);
  });

  it("adds decimal prices without float drift", () => {
    const chosen = [choose("size", "regular"), choose("extras", "cheese"), choose("extras", "sauce")];

    expect(fromCents(unitPriceInCents(dish(0), chosen))).toBe("0.30");
  });

  it("returns the base price of a dish without options", () => {
    expect(unitPriceInCents({ basePrice: 19.99, optionGroups: [] }, [])).toBe(1999);
  });

  it("accepts a discount that brings the price to exactly 0", () => {
    expect(unitPriceInCents(dish(200), [choose("size", "tiny")])).toBe(0);
  });

  it("throws MenuItemUnavailableError when the adjustments bring the price below 0", () => {
    expect(() => unitPriceInCents(dish(199.99), [choose("size", "tiny")])).toThrow(MenuItemUnavailableError);
  });

  it.each([
    ["a value of another group", [choose("size", "regular"), choose("extras", "large")]],
    ["a group of another dish", [choose("size", "regular"), choose("sauces", "cheese")]],
    ["a value the dish does not have", [choose("size", "huge")]],
    ["no choice for a required group", []],
    ["more choices than the group allows", [choose("size", "regular"), choose("size", "large")]],
    [
      "more extras than the maximum",
      [choose("size", "regular"), choose("extras", "cheese"), choose("extras", "sauce"), choose("extras", "bread")],
    ],
  ])("throws CartOptionsError for %s", (_name, chosen) => {
    expect(() => unitPriceInCents(dish(), chosen)).toThrow(CartOptionsError);
  });

  it("enforces the minimum of a group that is not marked required", () => {
    const [size] = dish().optionGroups;
    const item = { basePrice: 10, optionGroups: [{ ...size!, isRequired: false, minSelection: 2, maxSelection: 3 }] };

    expect(() => unitPriceInCents(item, [choose("size", "regular")])).toThrow(CartOptionsError);
  });
});

describe("toCents", () => {
  it.each<[number | string, number]>([
    ["19.99", 1999],
    [0.1, 10],
    ["-5.50", -550],
  ])("reads %s as %s cents", (amount, cents) => {
    expect(toCents(amount)).toBe(cents);
  });
});

describe("findIdenticalLine", () => {
  const lines = [{ id: "line-1", menuItemId: "grill", specialInstructions: "No onions" }];
  const lineOptions = [
    { shoppingCartItemId: "line-1", optionValueId: "large" },
    { shoppingCartItemId: "line-1", optionValueId: "cheese" },
    { shoppingCartItemId: "line-2", optionValueId: "sauce" },
  ];
  const wanted = {
    menuItemId: "grill",
    specialInstructions: "No onions",
    options: [choose("extras", "cheese"), choose("size", "large")],
  };

  it("finds the line with the same dish, note and options in any order", () => {
    expect(findIdenticalLine(lines, lineOptions, wanted)).toBe(lines[0]);
  });

  it.each([
    ["another dish", { menuItemId: "soup" }],
    ["another note", { specialInstructions: null }],
    ["fewer options", { options: [choose("size", "large")] }],
    ["one more option", { options: [...wanted.options, choose("extras", "sauce")] }],
    ["another option", { options: [choose("size", "regular"), choose("extras", "cheese")] }],
  ])("finds nothing for %s", (_name, change) => {
    expect(findIdenticalLine(lines, lineOptions, { ...wanted, ...change })).toBeUndefined();
  });
});
