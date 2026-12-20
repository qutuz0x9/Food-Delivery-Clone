import { describe, expect, it } from "vitest";
import { toMenuCategoryResponse } from "../menu.mapper.js";
import type { MenuCategoryRow } from "../menu.types.js";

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
