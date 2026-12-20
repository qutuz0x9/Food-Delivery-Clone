import { describe, expect, it, vi } from "vitest";
import type { RestaurantCuisinesRepository } from "../restaurant-cuisines.repository.js";
import { RestaurantCuisinesService } from "../restaurant-cuisines.service.js";
import { CuisineNameInUseError, CuisineNotFoundError, RestaurantNotFoundError } from "../restaurants.errors.js";
import type { RestaurantsRepository } from "../restaurants.repository.js";
import type { CuisineChanges, CuisineRow, NewCuisine, RestaurantWithUserRow } from "../restaurants.types.js";

const cuisineRow = (overrides: Partial<Record<keyof CuisineRow, unknown>> = {}) =>
  ({
    id: "cuisine-1",
    restaurantId: "restaurant-1",
    name: "Grills",
    isActive: true,
    createdAt: "2026-12-20 10:00:00",
    updatedAt: null,
    ...overrides,
  }) as unknown as CuisineRow;

const setup = () => {
  const cuisinesRepository = {
    findAllOwned: vi.fn(async (_restaurantId: string): Promise<CuisineRow[]> => [cuisineRow()]),
    create: vi.fn(async (_restaurantId: string, _data: NewCuisine): Promise<CuisineRow> => cuisineRow({ id: "cuisine-2" })),
    updateOwned: vi.fn(
      async (_restaurantId: string, _cuisineId: string, _changes: CuisineChanges): Promise<CuisineRow | null> =>
        cuisineRow({ name: "Grilled meats", updatedAt: "2026-12-20 11:00:00" }),
    ),
    deleteOwned: vi.fn(async (_restaurantId: string, _cuisineId: string): Promise<number> => 1),
  };
  const restaurantsRepository = {
    findByUserId: vi.fn(
      async (_userId: string): Promise<RestaurantWithUserRow | null> =>
        ({ id: "restaurant-1" }) as unknown as RestaurantWithUserRow,
    ),
  };
  const service = new RestaurantCuisinesService(
    cuisinesRepository as unknown as RestaurantCuisinesRepository,
    restaurantsRepository as unknown as RestaurantsRepository,
  );
  return { service, cuisinesRepository, restaurantsRepository };
};

describe("RestaurantCuisinesService", () => {
  describe("list", () => {
    it("lists the tags of the caller's restaurant and maps them", async () => {
      const { service, cuisinesRepository } = setup();

      const result = await service.list("user-1");

      expect(cuisinesRepository.findAllOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1");
      expect(result).toStrictEqual([
        { id: "cuisine-1", name: "Grills", isActive: true, createdAt: "2026-12-20T10:00:00.000Z", updatedAt: null },
      ]);
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and never lists", async () => {
      const { service, restaurantsRepository, cuisinesRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.list("user-1")).rejects.toThrow(RestaurantNotFoundError);

      expect(cuisinesRepository.findAllOwned).not.toHaveBeenCalled();
    });
  });

  describe("createOne", () => {
    it("creates the tag for the caller's restaurant and maps it", async () => {
      const { service, cuisinesRepository } = setup();

      const result = await service.createOne("user-1", { name: "Grills" });

      expect(cuisinesRepository.create).toHaveBeenCalledExactlyOnceWith("restaurant-1", { name: "Grills" });
      expect(result.id).toBe("cuisine-2");
    });

    it("lets CuisineNameInUseError from the repository through", async () => {
      const { service, cuisinesRepository } = setup();
      cuisinesRepository.create.mockRejectedValueOnce(new CuisineNameInUseError());

      await expect(service.createOne("user-1", { name: "Grills" })).rejects.toThrow(CuisineNameInUseError);
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and never creates", async () => {
      const { service, restaurantsRepository, cuisinesRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.createOne("user-1", { name: "Grills" })).rejects.toThrow(RestaurantNotFoundError);

      expect(cuisinesRepository.create).not.toHaveBeenCalled();
    });
  });

  describe("updateOne", () => {
    it("passes only the sent fields with the caller's restaurant id, and maps the row", async () => {
      const { service, cuisinesRepository } = setup();

      const result = await service.updateOne("user-1", "cuisine-1", { name: "Grilled meats" });

      expect(cuisinesRepository.updateOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "cuisine-1", {
        name: "Grilled meats",
      });
      expect(result).toStrictEqual({
        id: "cuisine-1",
        name: "Grilled meats",
        isActive: true,
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T11:00:00.000Z",
      });
    });

    it("leaves out a field that is present but undefined", async () => {
      const { service, cuisinesRepository } = setup();

      await service.updateOne("user-1", "cuisine-1", { name: "Grilled meats", isActive: undefined });

      expect(cuisinesRepository.updateOwned.mock.calls[0]?.[2]).toStrictEqual({ name: "Grilled meats" });
    });

    it("throws CuisineNotFoundError when no tag of the caller has the id", async () => {
      const { service, cuisinesRepository } = setup();
      cuisinesRepository.updateOwned.mockResolvedValueOnce(null);

      await expect(service.updateOne("user-1", "cuisine-9", { isActive: false })).rejects.toThrow(CuisineNotFoundError);
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and never updates", async () => {
      const { service, restaurantsRepository, cuisinesRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.updateOne("user-1", "cuisine-1", { isActive: false })).rejects.toThrow(RestaurantNotFoundError);

      expect(cuisinesRepository.updateOwned).not.toHaveBeenCalled();
    });
  });

  describe("deleteOne", () => {
    it("deletes the tag through the caller's restaurant id", async () => {
      const { service, cuisinesRepository } = setup();

      await service.deleteOne("user-1", "cuisine-1");

      expect(cuisinesRepository.deleteOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "cuisine-1");
    });

    it("throws CuisineNotFoundError when nothing was deleted", async () => {
      const { service, cuisinesRepository } = setup();
      cuisinesRepository.deleteOwned.mockResolvedValueOnce(0);

      await expect(service.deleteOne("user-1", "cuisine-9")).rejects.toThrow(CuisineNotFoundError);
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and never deletes", async () => {
      const { service, restaurantsRepository, cuisinesRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.deleteOne("user-1", "cuisine-1")).rejects.toThrow(RestaurantNotFoundError);

      expect(cuisinesRepository.deleteOwned).not.toHaveBeenCalled();
    });
  });
});
