import { describe, expect, it, vi } from "vitest";
import { RestaurantNotFoundError } from "../../restaurants/restaurants.errors.js";
import type { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuItemNotFoundError } from "../menu.errors.js";
import type {
  MenuCategoryRow,
  MenuItemImageRow,
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  MenuItemRow,
  PublicMenuItemRow,
} from "../menu.types.js";
import type { PublicMenuRepository } from "../public-menu.repository.js";
import { PublicMenuService } from "../public-menu.service.js";

const RESTAURANT_ID = "4f5e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f";
const CAT_GRILLS_ID = "a7b8c9d0-e1f2-4a3b-8c9d-0e1f2a3b4c5d";
const CAT_EMPTY_ID = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";
const ITEM_1_ID = "b8c9d0e1-f2a3-4b4c-5d6e-7f8a9b0c1d2e";
const ITEM_2_ID = "d8e9f0a1-b2c3-4d4e-5f6a-7b8c9d0e1f2a";

const categoryRow = (id: string, name: string, displayOrder: number | null): MenuCategoryRow =>
  ({
    id,
    restaurantId: RESTAURANT_ID,
    name,
    displayOrder,
    isActive: true,
    createdAt: "2026-12-20 10:00:00",
  }) as unknown as MenuCategoryRow;

const itemRow = (id: string, categoryId: string, name: string, isAvailable = true): MenuItemRow =>
  ({
    id,
    restaurantId: RESTAURANT_ID,
    categoryId,
    name,
    description: "Tasty",
    basePrice: "150.00",
    isAvailable,
    isActive: true,
    preparationTime: 20,
    createdAt: "2026-12-20 10:00:00",
    updatedAt: "2026-12-20 10:00:00",
  }) as unknown as MenuItemRow;

const publicItem: PublicMenuItemRow = {
  id: ITEM_1_ID,
  name: "Grilled Kofta",
  description: "Tasty",
  basePrice: "150.00",
  isAvailable: true,
  preparationTime: 20,
  categoryId: CAT_GRILLS_ID,
  categoryName: "Grills",
  restaurantId: RESTAURANT_ID,
  restaurantName: "Nile Grill House",
};

const setup = ({
  isRestaurantPublic = vi.fn(async () => true),
  findActiveCategoriesByRestaurant = vi.fn(async (): Promise<MenuCategoryRow[]> => [
    categoryRow(CAT_GRILLS_ID, "Grills", 1),
  ]),
  findActiveItemsByRestaurant = vi.fn(async (): Promise<MenuItemRow[]> => [
    itemRow(ITEM_1_ID, CAT_GRILLS_ID, "Grilled Kofta"),
  ]),
  searchPublicItems = vi.fn(async () => ({ rows: [publicItem], totalItems: 1 })),
  findPublicItemById = vi.fn(async (): Promise<PublicMenuItemRow | null> => publicItem),
  findImages = vi.fn(async (): Promise<MenuItemImageRow[]> => []),
  findOptionGroups = vi.fn(async (): Promise<MenuItemOptionGroupRow[]> => []),
  findOptionValues = vi.fn(async (): Promise<MenuItemOptionValueRow[]> => []),
  findOrderableItemIds = vi.fn(async (): Promise<string[]> => [ITEM_1_ID]),
} = {}) => {
  const publicMenuRepository = {
    isRestaurantPublic,
    findActiveCategoriesByRestaurant,
    findActiveItemsByRestaurant,
    searchPublicItems,
    findPublicItemById,
    findOrderableItemIds,
  } as unknown as PublicMenuRepository;
  const itemsRepository = {
    findImages,
    findOptionGroups,
    findOptionValues,
  } as unknown as Pick<MenuItemsRepository, "findImages" | "findOptionGroups" | "findOptionValues">;
  const service = new PublicMenuService(publicMenuRepository, itemsRepository);
  return {
    service,
    isRestaurantPublic,
    findActiveCategoriesByRestaurant,
    findActiveItemsByRestaurant,
    searchPublicItems,
    findPublicItemById,
    findImages,
    findOptionGroups,
    findOptionValues,
    findOrderableItemIds,
  };
};

describe("PublicMenuService", () => {
  describe("getRestaurantMenu", () => {
    it("throws RestaurantNotFoundError when the restaurant is not public and never reads categories or items", async () => {
      const { service, findActiveCategoriesByRestaurant, findActiveItemsByRestaurant } = setup({
        isRestaurantPublic: vi.fn(async () => false),
      });

      await expect(service.getRestaurantMenu(RESTAURANT_ID)).rejects.toThrow(RestaurantNotFoundError);
      expect(findActiveCategoriesByRestaurant).not.toHaveBeenCalled();
      expect(findActiveItemsByRestaurant).not.toHaveBeenCalled();
    });

    it("returns an empty categories array without loading items when there are no active categories", async () => {
      const { service, findActiveItemsByRestaurant, findImages } = setup({
        findActiveCategoriesByRestaurant: vi.fn(async () => []),
      });

      const result = await service.getRestaurantMenu(RESTAURANT_ID);

      expect(result).toStrictEqual({ restaurantId: RESTAURANT_ID, categories: [] });
      expect(findActiveItemsByRestaurant).not.toHaveBeenCalled();
      expect(findImages).not.toHaveBeenCalled();
    });

    it("omits empty active categories, skips items in inactive categories, and attaches each item's first image", async () => {
      const { service, findImages } = setup({
        findActiveCategoriesByRestaurant: vi.fn(async () => [
          categoryRow(CAT_GRILLS_ID, "Grills", 1),
          categoryRow(CAT_EMPTY_ID, "Desserts", 2),
        ]),
        findActiveItemsByRestaurant: vi.fn(async () => [
          itemRow(ITEM_1_ID, CAT_GRILLS_ID, "Grilled Kofta", true),
          itemRow(ITEM_2_ID, CAT_GRILLS_ID, "Sold Out Kebab", false),
          itemRow("orphan-item", "inactive-category-id", "Hidden Dish", true),
        ]),
        findImages: vi.fn(async (): Promise<MenuItemImageRow[]> => [
          { id: "img-1", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 0 },
          { id: "img-2", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/2.jpg", displayOrder: 1 },
        ] as unknown as MenuItemImageRow[]),
      });

      const result = await service.getRestaurantMenu(RESTAURANT_ID);

      expect(findImages).toHaveBeenCalledExactlyOnceWith([ITEM_1_ID, ITEM_2_ID]);
      expect(result).toStrictEqual({
        restaurantId: RESTAURANT_ID,
        categories: [
          {
            id: CAT_GRILLS_ID,
            name: "Grills",
            displayOrder: 1,
            items: [
              {
                id: ITEM_1_ID,
                name: "Grilled Kofta",
                description: "Tasty",
                basePrice: 150,
                isAvailable: true,
                preparationTime: 20,
                imageUrl: "https://cdn.example.com/1.jpg",
                categoryId: CAT_GRILLS_ID,
                categoryName: "Grills",
              },
              {
                id: ITEM_2_ID,
                name: "Sold Out Kebab",
                description: "Tasty",
                basePrice: 150,
                isAvailable: false,
                preparationTime: 20,
                imageUrl: null,
                categoryId: CAT_GRILLS_ID,
                categoryName: "Grills",
              },
            ],
          },
        ],
      });
    });
  });

  describe("searchMenuItems", () => {
    it("passes filters and pagination, attaches the first image per item, and returns PaginationMeta", async () => {
      const { service, searchPublicItems, findImages } = setup({
        searchPublicItems: vi.fn(async () => ({ rows: [publicItem], totalItems: 25 })),
        findImages: vi.fn(async (): Promise<MenuItemImageRow[]> => [
          { id: "img-1", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 0 },
          { id: "img-2", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/2.jpg", displayOrder: 1 },
        ] as unknown as MenuItemImageRow[]),
      });

      const result = await service.searchMenuItems({
        search: "kofta",
        restaurantId: RESTAURANT_ID,
        minPrice: 50,
        maxPrice: 300,
        page: 2,
        limit: 10,
      });

      expect(searchPublicItems).toHaveBeenCalledExactlyOnceWith(
        { search: "kofta", restaurantId: RESTAURANT_ID, minPrice: 50, maxPrice: 300 },
        { page: 2, limit: 10 },
      );
      expect(findImages).toHaveBeenCalledExactlyOnceWith([ITEM_1_ID]);
      expect(result).toStrictEqual({
        items: [
          {
            id: ITEM_1_ID,
            name: "Grilled Kofta",
            description: "Tasty",
            basePrice: 150,
            isAvailable: true,
            preparationTime: 20,
            imageUrl: "https://cdn.example.com/1.jpg",
            categoryId: CAT_GRILLS_ID,
            categoryName: "Grills",
            restaurantId: RESTAURANT_ID,
            restaurantName: "Nile Grill House",
          },
        ],
        pagination: { page: 2, limit: 10, totalItems: 25, totalPages: 3 },
      });
    });

    it("skips findImages when search returns no rows", async () => {
      const { service, findImages } = setup({
        searchPublicItems: vi.fn(async () => ({ rows: [], totalItems: 0 })),
      });

      const result = await service.searchMenuItems({ page: 1, limit: 20 });

      expect(findImages).not.toHaveBeenCalled();
      expect(result).toStrictEqual({
        items: [],
        pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      });
    });
  });

  describe("getMenuItem", () => {
    it("throws MenuItemNotFoundError when the item is missing or hidden and never loads images or options", async () => {
      const { service, findImages, findOptionGroups, findOptionValues } = setup({
        findPublicItemById: vi.fn(async () => null),
      });

      await expect(service.getMenuItem(ITEM_1_ID)).rejects.toThrow(MenuItemNotFoundError);
      expect(findImages).not.toHaveBeenCalled();
      expect(findOptionGroups).not.toHaveBeenCalled();
      expect(findOptionValues).not.toHaveBeenCalled();
    });

    it("loads images, option groups, and option values and returns the public detail shape", async () => {
      const { service, findImages, findOptionGroups, findOptionValues } = setup({
        findImages: vi.fn(async (): Promise<MenuItemImageRow[]> => [
          { id: "img-1", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 0 },
        ] as unknown as MenuItemImageRow[]),
        findOptionGroups: vi.fn(async (): Promise<MenuItemOptionGroupRow[]> => [
          { id: "g-1", menuItemId: ITEM_1_ID, name: "Toppings", minSelection: 0, maxSelection: 3, isRequired: false },
        ] as unknown as MenuItemOptionGroupRow[]),
        findOptionValues: vi.fn(async (): Promise<MenuItemOptionValueRow[]> => [
          { id: "v-1", optionGroupId: "g-1", name: "Extra cheese", priceAdjustment: "15.00", displayOrder: 1 },
        ] as unknown as MenuItemOptionValueRow[]),
      });

      const result = await service.getMenuItem(ITEM_1_ID);

      expect(findImages).toHaveBeenCalledExactlyOnceWith([ITEM_1_ID]);
      expect(findOptionGroups).toHaveBeenCalledExactlyOnceWith(ITEM_1_ID);
      expect(findOptionValues).toHaveBeenCalledExactlyOnceWith(["g-1"]);
      expect(result).toStrictEqual({
        id: ITEM_1_ID,
        name: "Grilled Kofta",
        description: "Tasty",
        basePrice: 150,
        isAvailable: true,
        preparationTime: 20,
        categoryId: CAT_GRILLS_ID,
        categoryName: "Grills",
        restaurantId: RESTAURANT_ID,
        restaurantName: "Nile Grill House",
        images: ["https://cdn.example.com/1.jpg"],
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

  describe("describeItems", () => {
    it("gives each asked item its first image and whether it can still be ordered, asking once per item", async () => {
      const { service, findImages, findOrderableItemIds } = setup({
        findImages: vi.fn(async (): Promise<MenuItemImageRow[]> => [
          { id: "img-1", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 0 },
          { id: "img-2", menuItemId: ITEM_1_ID, imageUrl: "https://cdn.example.com/2.jpg", displayOrder: 1 },
        ] as unknown as MenuItemImageRow[]),
      });

      const described = await service.describeItems([ITEM_1_ID, ITEM_2_ID, ITEM_1_ID]);

      expect(findImages).toHaveBeenCalledExactlyOnceWith([ITEM_1_ID, ITEM_2_ID]);
      expect(findOrderableItemIds).toHaveBeenCalledExactlyOnceWith([ITEM_1_ID, ITEM_2_ID]);
      expect(Object.fromEntries(described)).toStrictEqual({
        [ITEM_1_ID]: { imageUrl: "https://cdn.example.com/1.jpg", isOrderable: true },
        [ITEM_2_ID]: { imageUrl: null, isOrderable: false },
      });
    });
  });
});
