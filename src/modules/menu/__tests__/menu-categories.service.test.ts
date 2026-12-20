import { describe, expect, it, vi } from "vitest";
import type { MenuCategoriesRepository } from "../menu-categories.repository.js";
import { MenuCategoriesService } from "../menu-categories.service.js";
import { MenuCategoryHasItemsError, MenuCategoryNameInUseError, MenuCategoryNotFoundError } from "../menu.errors.js";
import type { MenuCategoryChanges, MenuCategoryRow, NewMenuCategory } from "../menu.types.js";
import { NotFoundError } from "../../../common/errors/http-errors.js";

const categoryRow = (overrides: Partial<Record<keyof MenuCategoryRow, unknown>> = {}) =>
  ({
    id: "category-1",
    restaurantId: "restaurant-1",
    name: "Starters",
    displayOrder: 1,
    isActive: true,
    createdAt: "2026-12-20 10:00:00",
    ...overrides,
  }) as unknown as MenuCategoryRow;

const setup = () => {
  const repository = {
    findAllOwned: vi.fn(async (_restaurantId: string): Promise<MenuCategoryRow[]> => [categoryRow()]),
    findOwned: vi.fn(async (_restaurantId: string, _id: string): Promise<MenuCategoryRow | null> => categoryRow()),
    create: vi.fn(async (_restaurantId: string, _data: NewMenuCategory): Promise<MenuCategoryRow> => categoryRow({ id: "category-2" })),
    updateOwned: vi.fn(
      async (_restaurantId: string, _id: string, _changes: MenuCategoryChanges): Promise<MenuCategoryRow | null> =>
        categoryRow({ name: "Mains" }),
    ),
    deleteOwned: vi.fn(async (_restaurantId: string, _id: string): Promise<number> => 1),
  };
  const restaurantsService = { requireIdByUserId: vi.fn(async (_userId: string): Promise<string> => "restaurant-1") };
  const service = new MenuCategoriesService(repository as unknown as MenuCategoriesRepository, restaurantsService);
  return { service, repository, restaurantsService };
};

const restaurantGone = () => new NotFoundError("Restaurant profile not found", "RESTAURANT_NOT_FOUND");

describe("MenuCategoriesService", () => {
  describe("list", () => {
    it("lists the sections of the caller's restaurant and maps them", async () => {
      const { service, repository, restaurantsService } = setup();

      const result = await service.list("user-1");

      expect(restaurantsService.requireIdByUserId).toHaveBeenCalledExactlyOnceWith("user-1");
      expect(repository.findAllOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1");
      expect(result).toStrictEqual([
        { id: "category-1", name: "Starters", displayOrder: 1, isActive: true, createdAt: "2026-12-20T10:00:00.000Z" },
      ]);
    });

    it("lets the restaurant's 404 through and never lists", async () => {
      const { service, repository, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(restaurantGone());

      await expect(service.list("user-1")).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });

      expect(repository.findAllOwned).not.toHaveBeenCalled();
    });
  });

  describe("createOne", () => {
    it("creates the section for the caller's restaurant", async () => {
      const { service, repository } = setup();

      const result = await service.createOne("user-1", { name: "Starters", displayOrder: 1 });

      expect(repository.create).toHaveBeenCalledExactlyOnceWith("restaurant-1", { name: "Starters", displayOrder: 1 });
      expect(result.id).toBe("category-2");
    });

    it("lets MenuCategoryNameInUseError through", async () => {
      const { service, repository } = setup();
      repository.create.mockRejectedValueOnce(new MenuCategoryNameInUseError());

      await expect(service.createOne("user-1", { name: "Starters" })).rejects.toThrow(MenuCategoryNameInUseError);
    });

    it("lets the restaurant's 404 through and never creates", async () => {
      const { service, repository, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(restaurantGone());

      await expect(service.createOne("user-1", { name: "Starters" })).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });

      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe("getOne", () => {
    it("finds the section through the caller's restaurant id", async () => {
      const { service, repository } = setup();

      const result = await service.getOne("user-1", "category-1");

      expect(repository.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "category-1");
      expect(result.name).toBe("Starters");
    });

    it("throws MenuCategoryNotFoundError when no section of the caller has the id", async () => {
      const { service, repository } = setup();
      repository.findOwned.mockResolvedValueOnce(null);

      await expect(service.getOne("user-1", "category-9")).rejects.toThrow(MenuCategoryNotFoundError);
    });
  });

  describe("updateOne", () => {
    it("passes only the sent fields, a null displayOrder included", async () => {
      const { service, repository } = setup();

      await service.updateOne("user-1", "category-1", { displayOrder: null, isActive: undefined });

      expect(repository.updateOwned.mock.calls[0]).toStrictEqual(["restaurant-1", "category-1", { displayOrder: null }]);
    });

    it("throws MenuCategoryNotFoundError when no section of the caller has the id", async () => {
      const { service, repository } = setup();
      repository.updateOwned.mockResolvedValueOnce(null);

      await expect(service.updateOne("user-1", "category-9", { name: "Mains" })).rejects.toThrow(MenuCategoryNotFoundError);
    });

    it("lets the restaurant's 404 through and never updates", async () => {
      const { service, repository, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(restaurantGone());

      await expect(service.updateOne("user-1", "category-1", { name: "Mains" })).rejects.toMatchObject({
        code: "RESTAURANT_NOT_FOUND",
      });

      expect(repository.updateOwned).not.toHaveBeenCalled();
    });
  });

  describe("deleteOne", () => {
    it("deletes the section through the caller's restaurant id", async () => {
      const { service, repository } = setup();

      await service.deleteOne("user-1", "category-1");

      expect(repository.deleteOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "category-1");
    });

    it("throws MenuCategoryNotFoundError when nothing was deleted", async () => {
      const { service, repository } = setup();
      repository.deleteOwned.mockResolvedValueOnce(0);

      await expect(service.deleteOne("user-1", "category-9")).rejects.toThrow(MenuCategoryNotFoundError);
    });

    it("lets MenuCategoryHasItemsError through", async () => {
      const { service, repository } = setup();
      repository.deleteOwned.mockRejectedValueOnce(new MenuCategoryHasItemsError());

      await expect(service.deleteOne("user-1", "category-1")).rejects.toThrow(MenuCategoryHasItemsError);
    });

    it("lets the restaurant's 404 through and never deletes", async () => {
      const { service, repository, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(restaurantGone());

      await expect(service.deleteOne("user-1", "category-1")).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });

      expect(repository.deleteOwned).not.toHaveBeenCalled();
    });
  });
});
