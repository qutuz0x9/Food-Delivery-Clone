import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "../../../common/errors/http-errors.js";
import type { PageRequest } from "../../../common/pagination.js";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { MenuCategoriesRepository } from "../menu-categories.repository.js";
import type { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuItemsService } from "../menu-items.service.js";
import {
  MenuItemCategoryNotAvailableError,
  MenuItemInUseError,
  MenuItemNameInUseError,
  MenuItemNotFoundError,
} from "../menu.errors.js";
import type {
  MenuCategoryRow,
  MenuItemChanges,
  MenuItemFilters,
  MenuItemImageRow,
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  MenuItemRow,
  MenuItemWithCategoryRow,
  NewMenuItem,
} from "../menu.types.js";

const itemRow = (overrides: Partial<Record<keyof MenuItemWithCategoryRow, unknown>> = {}) =>
  ({
    id: "item-1",
    restaurantId: "restaurant-1",
    categoryId: "category-1",
    name: "Mixed Grill",
    description: null,
    basePrice: "150.00",
    isAvailable: true,
    isActive: true,
    preparationTime: 25,
    createdAt: "2026-12-20 10:00:00",
    updatedAt: "2026-12-20 10:00:00",
    category: { name: "Mains" },
    ...overrides,
  }) as unknown as MenuItemWithCategoryRow;

const category = (isActive = true) => ({ id: "category-1", name: "Mains", isActive }) as unknown as MenuCategoryRow;

const setup = () => {
  const tx = { label: "tx" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };
  const items = {
    findPageOwned: vi.fn(
      async (_restaurantId: string, _filters: MenuItemFilters, _page: PageRequest) => ({
        rows: [itemRow(), itemRow({ id: "item-2", category: { name: "Drinks" } })],
        totalItems: 41,
      }),
    ),
    findOwned: vi.fn(async (_restaurantId: string, _itemId: string, _client?: DbClient): Promise<MenuItemWithCategoryRow | null> => itemRow()),
    lockOwned: vi.fn(async (_restaurantId: string, _itemId: string, _tx: Tx): Promise<boolean> => true),
    findImages: vi.fn(
      async (_itemIds: readonly string[], _client?: DbClient): Promise<MenuItemImageRow[]> =>
        [
          { id: "img-1", menuItemId: "item-1", imageUrl: "https://cdn.example.com/first.jpg", displayOrder: 0 },
          { id: "img-2", menuItemId: "item-1", imageUrl: "https://cdn.example.com/second.jpg", displayOrder: 1 },
        ] as unknown as MenuItemImageRow[],
    ),
    findOptionGroups: vi.fn(async (_itemId: string, _client?: DbClient): Promise<MenuItemOptionGroupRow[]> =>
      [{ id: "g-1", menuItemId: "item-1", name: "Size", minSelection: 1, maxSelection: 1, isRequired: true }] as unknown as MenuItemOptionGroupRow[],
    ),
    findOptionValues: vi.fn(async (_groupIds: readonly string[], _client?: DbClient): Promise<MenuItemOptionValueRow[]> => []),
    create: vi.fn(async (_restaurantId: string, _data: NewMenuItem): Promise<MenuItemRow> => itemRow({ id: "item-9" })),
    updateOwned: vi.fn(
      async (_restaurantId: string, _itemId: string, _changes: MenuItemChanges): Promise<MenuItemRow | null> => itemRow(),
    ),
    deleteWithChildren: vi.fn(async (_restaurantId: string, _itemId: string, _client?: DbClient): Promise<number> => 1),
  };
  const categories = {
    findOwned: vi.fn(async (_restaurantId: string, _categoryId: string): Promise<MenuCategoryRow | null> => category()),
  };
  const restaurantsService = { requireIdByUserId: vi.fn(async (_userId: string): Promise<string> => "restaurant-1") };
  const files = {
    put: vi.fn(async (): Promise<void> => undefined),
    delete: vi.fn(async (_key: string): Promise<void> => undefined),
  };
  const service = new MenuItemsService(
    db as unknown as TransactionRunner,
    items as unknown as MenuItemsRepository,
    categories as unknown as MenuCategoriesRepository,
    restaurantsService,
    files,
  );
  return { service, tx, db, items, categories, restaurantsService, files };
};

const restaurantGone = () => new NotFoundError("Restaurant profile not found", "RESTAURANT_NOT_FOUND");

const newItem: NewMenuItem = { categoryId: "category-1", name: "Mixed Grill", basePrice: 150 };

describe("MenuItemsService", () => {
  describe("list", () => {
    it("passes the filters and page, maps each row with its category and first image, and builds the pagination", async () => {
      const { service, items } = setup();

      const result = await service.list("user-1", { page: 2, limit: 20, search: "grill", isActive: true });

      expect(items.findPageOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", { search: "grill", isActive: true }, { page: 2, limit: 20 });
      expect(items.findImages).toHaveBeenCalledExactlyOnceWith(["item-1", "item-2"]);
      expect(result.items.map((item) => [item.categoryName, item.imageUrl])).toStrictEqual([
        ["Mains", "https://cdn.example.com/first.jpg"],
        ["Drinks", null],
      ]);
      expect(result.pagination).toStrictEqual({ page: 2, limit: 20, totalItems: 41, totalPages: 3 });
    });

    it("lets the restaurant's 404 through and never lists", async () => {
      const { service, items, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(restaurantGone());

      await expect(service.list("user-1", { page: 1, limit: 20 })).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });

      expect(items.findPageOwned).not.toHaveBeenCalled();
    });
  });

  describe("createOne", () => {
    it("checks the section, then creates the item and answers it with the section's name and no extras", async () => {
      const { service, items, categories } = setup();

      const result = await service.createOne("user-1", newItem);

      expect(categories.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "category-1");
      expect(items.create).toHaveBeenCalledExactlyOnceWith("restaurant-1", newItem);
      expect(result).toMatchObject({ id: "item-9", categoryName: "Mains", basePrice: 150, images: [], optionGroups: [] });
    });

    it.each([
      ["missing", null],
      ["inactive", category(false)],
    ])("throws MenuItemCategoryNotAvailableError for a %s section, and never creates", async (_case, found) => {
      const { service, items, categories } = setup();
      categories.findOwned.mockResolvedValueOnce(found);

      await expect(service.createOne("user-1", newItem)).rejects.toThrow(MenuItemCategoryNotAvailableError);

      expect(items.create).not.toHaveBeenCalled();
    });

    it("lets MenuItemNameInUseError through", async () => {
      const { service, items } = setup();
      items.create.mockRejectedValueOnce(new MenuItemNameInUseError());

      await expect(service.createOne("user-1", newItem)).rejects.toThrow(MenuItemNameInUseError);
    });
  });

  describe("getOne", () => {
    it("reads the item's images, groups and the values of those groups", async () => {
      const { service, items } = setup();

      const result = await service.getOne("user-1", "item-1");

      expect(items.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1");
      expect(items.findOptionValues).toHaveBeenCalledExactlyOnceWith(["g-1"], undefined);
      expect(result.images).toHaveLength(2);
      expect(result.optionGroups).toMatchObject([{ id: "g-1", values: [] }]);
    });

    it("throws MenuItemNotFoundError when no item of the caller has the id, and reads nothing else", async () => {
      const { service, items } = setup();
      items.findOwned.mockResolvedValueOnce(null);

      await expect(service.getOne("user-1", "item-9")).rejects.toThrow(MenuItemNotFoundError);

      expect(items.findImages).not.toHaveBeenCalled();
    });
  });

  describe("updateOne", () => {
    it("passes only the sent fields and doesn't check the section when categoryId isn't sent", async () => {
      const { service, items, categories } = setup();

      await service.updateOne("user-1", "item-1", { basePrice: 9.5, description: undefined });

      expect(categories.findOwned).not.toHaveBeenCalled();
      expect(items.updateOwned.mock.calls[0]).toStrictEqual(["restaurant-1", "item-1", { basePrice: 9.5 }]);
    });

    it("refuses a new section that is inactive, and never updates", async () => {
      const { service, items, categories } = setup();
      categories.findOwned.mockResolvedValueOnce(category(false));

      await expect(service.updateOne("user-1", "item-1", { categoryId: "category-2" })).rejects.toThrow(
        MenuItemCategoryNotAvailableError,
      );

      expect(items.updateOwned).not.toHaveBeenCalled();
    });

    it("throws MenuItemNotFoundError when nothing was updated", async () => {
      const { service, items } = setup();
      items.updateOwned.mockResolvedValueOnce(null);

      await expect(service.updateOne("user-1", "item-9", { name: "Kofta" })).rejects.toThrow(MenuItemNotFoundError);
    });
  });

  describe("deleteOne", () => {
    it("proves ownership and deletes with the same transaction", async () => {
      const { service, tx, items } = setup();

      await service.deleteOne("user-1", "item-1");

      expect(items.lockOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1", tx);
      expect(items.findImages).toHaveBeenCalledExactlyOnceWith(["item-1"], tx);
      expect(items.deleteWithChildren).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1", tx);
    });

    it("throws MenuItemNotFoundError for another restaurant's item, and deletes nothing", async () => {
      const { service, items } = setup();
      items.lockOwned.mockResolvedValueOnce(false);

      await expect(service.deleteOne("user-1", "item-9")).rejects.toThrow(MenuItemNotFoundError);

      expect(items.deleteWithChildren).not.toHaveBeenCalled();
    });

    it("lets MenuItemInUseError through and keeps the files", async () => {
      const { service, items, files } = setup();
      items.findImages.mockResolvedValueOnce([{ imageUrl: "menu-items/item-1/a.png" }] as unknown as MenuItemImageRow[]);
      items.deleteWithChildren.mockRejectedValueOnce(new MenuItemInUseError());

      await expect(service.deleteOne("user-1", "item-1")).rejects.toThrow(MenuItemInUseError);

      expect(files.delete).not.toHaveBeenCalled();
    });

    it("deletes our own files after the commit, and leaves a full URL alone", async () => {
      const { service, db, tx, items, files } = setup();
      const steps: string[] = [];
      items.findImages.mockResolvedValueOnce([
        { imageUrl: "menu-items/item-1/a.png" },
        { imageUrl: "https://images.example.com/seed.png" },
        { imageUrl: "menu-items/item-1/b.png" },
      ] as unknown as MenuItemImageRow[]);
      db.transaction.mockImplementationOnce(async (callback) => {
        const result = await callback(tx);
        steps.push("commit");
        return result;
      });
      files.delete.mockImplementation(async (key) => void steps.push(key));

      await service.deleteOne("user-1", "item-1");

      expect(steps).toStrictEqual(["commit", "menu-items/item-1/a.png", "menu-items/item-1/b.png"]);
    });

    it("resolves when the item is deleted but a file can't be", async () => {
      const { service, items, files } = setup();
      items.findImages.mockResolvedValueOnce([{ imageUrl: "menu-items/item-1/a.png" }] as unknown as MenuItemImageRow[]);
      files.delete.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.deleteOne("user-1", "item-1")).resolves.toBeUndefined();
    });
  });

  describe("setAvailability", () => {
    it("changes only isAvailable and answers the stored value", async () => {
      const { service, items } = setup();
      items.updateOwned.mockResolvedValueOnce(itemRow({ isAvailable: false }));

      const result = await service.setAvailability("user-1", "item-1", { isAvailable: false });

      expect(items.updateOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1", { isAvailable: false });
      expect(result).toStrictEqual({ itemId: "item-1", isAvailable: false });
    });

    it("throws MenuItemNotFoundError when nothing was updated", async () => {
      const { service, items } = setup();
      items.updateOwned.mockResolvedValueOnce(null);

      await expect(service.setAvailability("user-1", "item-9", { isAvailable: true })).rejects.toThrow(MenuItemNotFoundError);
    });
  });
});
