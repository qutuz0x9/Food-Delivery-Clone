import { describe, expect, it } from "vitest";
import {
  toMenuCategoryResponse,
  toMenuItemDetail,
  toMenuItemImageResponse,
  toMenuItemSummary,
  toOptionGroupResponse,
  toOptionValueResponse,
  toPublicMenuCategory,
  toPublicMenuItemDetail,
  toPublicMenuItemSearchResult,
  toPublicMenuItemSummary,
} from "../menu.mapper.js";
import type {
  MenuCategoryRow,
  MenuItemImageRow,
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  MenuItemRow,
  PublicMenuItemRow,
} from "../menu.types.js";

describe("toMenuCategoryResponse", () => {
  it("lists only the response fields, with an ISO createdAt", () => {
    const row = {
      id: "category-1",
      restaurantId: "restaurant-1",
      name: "Starters",
      displayOrder: 2,
      isActive: false,
      createdAt: "2026-12-20 10:00:00.25",
    } as unknown as MenuCategoryRow;

    const result = toMenuCategoryResponse(row);

    expect(result).toStrictEqual({
      id: "category-1",
      name: "Starters",
      displayOrder: 2,
      isActive: false,
      createdAt: "2026-12-20T10:00:00.250Z",
    });
  });

  it("keeps a null displayOrder", () => {
    const row = { id: "c", name: "Mains", displayOrder: null, isActive: true, createdAt: "2026-12-20 10:00:00" } as unknown as MenuCategoryRow;

    const result = toMenuCategoryResponse(row);

    expect(result.displayOrder).toBeNull();
  });
});

const itemRow = {
  id: "item-1",
  restaurantId: "restaurant-1",
  categoryId: "category-1",
  name: "Mixed Grill",
  description: null,
  basePrice: "19.99",
  isAvailable: false,
  isActive: true,
  preparationTime: 25,
  createdAt: "2026-12-20 10:00:00",
  updatedAt: "2026-12-20 11:00:00",
} as unknown as MenuItemRow;

describe("toMenuItemSummary", () => {
  it("lists only the summary fields, with the price as a number", () => {
    const result = toMenuItemSummary(itemRow, "Mains", "https://cdn.example.com/a.jpg");

    expect(result).toStrictEqual({
      id: "item-1",
      categoryId: "category-1",
      categoryName: "Mains",
      name: "Mixed Grill",
      basePrice: 19.99,
      isAvailable: false,
      isActive: true,
      preparationTime: 25,
      imageUrl: "https://cdn.example.com/a.jpg",
    });
  });
});

describe("toMenuItemDetail", () => {
  it("nests each value under its own group and lists only the detail fields", () => {
    const images = [{ id: "img-1", menuItemId: "item-1", imageUrl: "https://cdn.example.com/a.jpg", displayOrder: 0 }] as unknown as MenuItemImageRow[];
    const optionGroups = [
      { id: "g-1", menuItemId: "item-1", name: "Size", minSelection: 1, maxSelection: 1, isRequired: true },
      { id: "g-2", menuItemId: "item-1", name: "Extras", minSelection: 0, maxSelection: 3, isRequired: false },
    ] as unknown as MenuItemOptionGroupRow[];
    const optionValues = [
      { id: "v-1", optionGroupId: "g-1", name: "Large", priceAdjustment: "20.00", displayOrder: 1 },
      { id: "v-2", optionGroupId: "g-2", name: "Cheese", priceAdjustment: "5.50", displayOrder: 0 },
    ] as unknown as MenuItemOptionValueRow[];

    const result = toMenuItemDetail(itemRow, "Mains", { images, optionGroups, optionValues });

    expect(result).toStrictEqual({
      id: "item-1",
      categoryId: "category-1",
      categoryName: "Mains",
      name: "Mixed Grill",
      description: null,
      basePrice: 19.99,
      isAvailable: false,
      isActive: true,
      preparationTime: 25,
      images: [{ id: "img-1", imageUrl: "https://cdn.example.com/a.jpg", displayOrder: 0 }],
      optionGroups: [
        { id: "g-1", name: "Size", minSelection: 1, maxSelection: 1, isRequired: true, values: [{ id: "v-1", name: "Large", priceAdjustment: 20, displayOrder: 1 }] },
        { id: "g-2", name: "Extras", minSelection: 0, maxSelection: 3, isRequired: false, values: [{ id: "v-2", name: "Cheese", priceAdjustment: 5.5, displayOrder: 0 }] },
      ],
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T11:00:00.000Z",
    });
  });
});

describe("toOptionGroupResponse", () => {
  it("keeps only the group's own values, mapped with the price as a number", () => {
    const group = { id: "g-1", menuItemId: "item-1", name: "Size", minSelection: 1, maxSelection: 1, isRequired: true } as unknown as MenuItemOptionGroupRow;
    const values = [
      { id: "v-1", optionGroupId: "g-1", name: "Small", priceAdjustment: "-5.00", displayOrder: 0 },
      { id: "v-2", optionGroupId: "g-other", name: "Cheese", priceAdjustment: "3.00", displayOrder: 0 },
    ] as unknown as MenuItemOptionValueRow[];

    const result = toOptionGroupResponse(group, values);

    expect(result).toStrictEqual({
      id: "g-1",
      name: "Size",
      minSelection: 1,
      maxSelection: 1,
      isRequired: true,
      values: [{ id: "v-1", name: "Small", priceAdjustment: -5, displayOrder: 0 }],
    });
  });
});

describe("toOptionValueResponse", () => {
  it("lists only the value fields", () => {
    const value = { id: "v-1", optionGroupId: "g-1", name: "Large", priceAdjustment: "20.00", displayOrder: null } as unknown as MenuItemOptionValueRow;

    const result = toOptionValueResponse(value);

    expect(result).toStrictEqual({ id: "v-1", name: "Large", priceAdjustment: 20, displayOrder: null });
  });
});

const publicItemRow: PublicMenuItemRow = {
  id: "item-1",
  name: "Grilled Kofta",
  description: "Served with rice",
  basePrice: "150.50",
  isAvailable: true,
  preparationTime: 20,
  categoryId: "cat-1",
  categoryName: "Grills",
  restaurantId: "res-1",
  restaurantName: "Nile Grill House",
};

describe("toPublicMenuItemSummary", () => {
  it("lists only the public summary fields without isActive or timestamps", () => {
    const result = toPublicMenuItemSummary(itemRow, "Mains", "https://cdn.example.com/a.jpg");

    expect(result).toStrictEqual({
      id: "item-1",
      name: "Mixed Grill",
      description: null,
      basePrice: 19.99,
      isAvailable: false,
      preparationTime: 25,
      imageUrl: "https://cdn.example.com/a.jpg",
      categoryId: "category-1",
      categoryName: "Mains",
    });
  });
});

describe("toPublicMenuCategory", () => {
  it("lists only the public category fields with its mapped items", () => {
    const category = {
      id: "cat-1",
      restaurantId: "res-1",
      name: "Grills",
      displayOrder: 1,
      isActive: true,
      createdAt: "2026-12-20 10:00:00",
    } as unknown as MenuCategoryRow;
    const item = toPublicMenuItemSummary(itemRow, "Grills", null);

    const result = toPublicMenuCategory(category, [item]);

    expect(result).toStrictEqual({
      id: "cat-1",
      name: "Grills",
      displayOrder: 1,
      items: [item],
    });
  });
});

describe("toPublicMenuItemSearchResult", () => {
  it("lists only the public search result fields with basePrice as a number", () => {
    const result = toPublicMenuItemSearchResult(publicItemRow, "https://cdn.example.com/1.jpg");

    expect(result).toStrictEqual({
      id: "item-1",
      name: "Grilled Kofta",
      description: "Served with rice",
      basePrice: 150.5,
      isAvailable: true,
      preparationTime: 20,
      imageUrl: "https://cdn.example.com/1.jpg",
      categoryId: "cat-1",
      categoryName: "Grills",
      restaurantId: "res-1",
      restaurantName: "Nile Grill House",
    });
  });
});

describe("toPublicMenuItemDetail", () => {
  it("maps images to URL strings and nests option values under their groups", () => {
    const images = [
      { id: "img-1", menuItemId: "item-1", imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 0 },
      { id: "img-2", menuItemId: "item-1", imageUrl: "https://cdn.example.com/2.jpg", displayOrder: 1 },
    ] as unknown as MenuItemImageRow[];
    const optionGroups = [
      { id: "g-1", menuItemId: "item-1", name: "Toppings", minSelection: 0, maxSelection: 3, isRequired: false },
    ] as unknown as MenuItemOptionGroupRow[];
    const optionValues = [
      { id: "v-1", optionGroupId: "g-1", name: "Extra cheese", priceAdjustment: "15.00", displayOrder: 1 },
    ] as unknown as MenuItemOptionValueRow[];

    const result = toPublicMenuItemDetail(publicItemRow, { images, optionGroups, optionValues });

    expect(result).toStrictEqual({
      id: "item-1",
      name: "Grilled Kofta",
      description: "Served with rice",
      basePrice: 150.5,
      isAvailable: true,
      preparationTime: 20,
      categoryId: "cat-1",
      categoryName: "Grills",
      restaurantId: "res-1",
      restaurantName: "Nile Grill House",
      images: ["https://cdn.example.com/1.jpg", "https://cdn.example.com/2.jpg"],
      optionGroups: [
        {
          id: "g-1",
          name: "Toppings",
          minSelection: 0,
          maxSelection: 3,
          isRequired: false,
          values: [{ id: "v-1", name: "Extra cheese", priceAdjustment: 15, displayOrder: 1 }],
        },
      ],
    });
  });
});

describe("a stored image key", () => {
  const key = "menu-items/item-1/a.png";
  const row = { id: "img-1", menuItemId: "item-1", imageUrl: key, displayOrder: 0 } as unknown as MenuItemImageRow;
  const publicRow = { ...itemRow, categoryName: "Mains", restaurantName: "Nile Grill" } as unknown as PublicMenuItemRow;
  const extras = { images: [row], optionGroups: [], optionValues: [] };

  it.each([
    ["toMenuItemImageResponse", () => toMenuItemImageResponse(row).imageUrl],
    ["toMenuItemSummary", () => toMenuItemSummary(itemRow, "Mains", key).imageUrl],
    ["toMenuItemDetail", () => toMenuItemDetail(itemRow, "Mains", extras).images[0]?.imageUrl],
    ["toPublicMenuItemSummary", () => toPublicMenuItemSummary(itemRow, "Mains", key).imageUrl],
    ["toPublicMenuItemSearchResult", () => toPublicMenuItemSearchResult(publicRow, key).imageUrl],
    ["toPublicMenuItemDetail", () => toPublicMenuItemDetail(publicRow, extras).images[0]],
  ])("becomes a full URL in %s", (_name, imageUrl) => {
    expect(imageUrl()).toMatch(/^https?:\/\/.+\/menu-items\/item-1\/a\.png$/);
  });
});
