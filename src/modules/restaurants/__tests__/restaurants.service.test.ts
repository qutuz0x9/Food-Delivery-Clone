import { describe, expect, it, vi } from "vitest";
import type { DbClient } from "../../../prisma/db.js";
import type { CitiesService } from "../../cities/index.js";
import { BranchCityNotAvailableError } from "../restaurants.errors.js";
import type { RestaurantsRepository } from "../restaurants.repository.js";
import { RestaurantsService } from "../restaurants.service.js";
import type {
  BranchRow,
  BranchWithCityRow,
  NewBranch,
  NewRestaurant,
  RestaurantRow,
  RestaurantWithUserRow,
} from "../restaurants.types.js";

const restaurantRow = {
  id: "restaurant-1",
  userId: "user-1",
  name: "Nile Grill House",
  description: null,
  logoUrl: null,
  coverImageUrl: null,
  status: "pending",
  minimumOrderAmount: "0.00",
  deliveryFee: "0.00",
  estimatedDeliveryTime: null,
  ratingAverage: "0.00",
  ratingCount: 0,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: null,
} as unknown as RestaurantRow;

const branchRow = {
  id: "branch-1",
  restaurantId: "restaurant-1",
  cityId: "city-1",
  label: "Ramses Branch",
  street: "15 Ramses St",
  building: null,
  latitude: "30.056100",
  longitude: "31.239400",
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: null,
} as unknown as BranchRow;

const restaurantWithUser = {
  ...restaurantRow,
  user: { email: "contact@nilegrill.example.com", phoneNumber: "+201234567890" },
} as RestaurantWithUserRow;

const branchWithCity = { ...branchRow, city: { id: "city-1", name: "Cairo", country: "Egypt" } } as BranchWithCityRow;

const branchResponse = {
  id: "branch-1",
  label: "Ramses Branch",
  city: { id: "city-1", name: "Cairo", country: "Egypt" },
  street: "15 Ramses St",
  building: null,
  latitude: 30.0561,
  longitude: 31.2394,
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: null,
};

const newBranch: NewBranch = {
  label: "Ramses Branch",
  cityId: "city-1",
  street: "15 Ramses St",
  latitude: 30.0561,
  longitude: 31.2394,
};

const setup = () => {
  const tx = { label: "transaction client" } as unknown as DbClient;
  const repository = {
    findPublicCuisineNames: vi.fn(async (): Promise<string[]> => []),
    createRestaurant: vi.fn(async (_data: NewRestaurant, _client?: DbClient): Promise<RestaurantRow> => restaurantRow),
    createBranch: vi.fn(
      async (_restaurantId: string, _data: NewBranch, _client?: DbClient): Promise<BranchRow> => branchRow,
    ),
    findByUserId: vi.fn(
      async (_userId: string, _client?: DbClient): Promise<RestaurantWithUserRow | null> => restaurantWithUser,
    ),
    findBranches: vi.fn(
      async (_restaurantId: string, _client?: DbClient): Promise<BranchWithCityRow[]> => [branchWithCity],
    ),
  };
  const cities = { isActive: vi.fn(async (_cityId: string): Promise<boolean> => true) };
  const service = new RestaurantsService(
    repository as unknown as RestaurantsRepository,
    cities as unknown as CitiesService,
  );
  return { service, tx, repository, cities };
};

describe("RestaurantsService", () => {
  describe("listPublicCuisines", () => {
    it("returns the names in the repository's order", async () => {
      const { service, repository } = setup();
      repository.findPublicCuisineNames.mockResolvedValue(["Burgers", "Desserts", "Grills"]);

      await expect(service.listPublicCuisines()).resolves.toStrictEqual(["Burgers", "Desserts", "Grills"]);
      expect(repository.findPublicCuisineNames).toHaveBeenCalledOnce();
    });

    it("returns an empty list when no visible restaurant has a tag", async () => {
      const { service } = setup();

      await expect(service.listPublicCuisines()).resolves.toStrictEqual([]);
    });
  });

  describe("assertBranchCityAvailable", () => {
    it("resolves when the city is active", async () => {
      const { service, cities } = setup();

      await expect(service.assertBranchCityAvailable("city-1")).resolves.toBeUndefined();
      expect(cities.isActive).toHaveBeenCalledExactlyOnceWith("city-1");
    });

    it("throws BranchCityNotAvailableError on branch.cityId when the city is unknown or inactive", async () => {
      const { service, cities } = setup();
      cities.isActive.mockResolvedValue(false);

      const error: unknown = await service.assertBranchCityAvailable("city-1").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BranchCityNotAvailableError);
      expect(error).toMatchObject({ statusCode: 400, fields: { "branch.cityId": "City not found or not active" } });
    });
  });

  describe("createProfile", () => {
    it("creates the restaurant, then its branch, both with the transaction client, and returns them", async () => {
      const { service, tx, repository } = setup();

      const result = await service.createProfile(
        { userId: "user-1", name: "Nile Grill House", description: null, branch: newBranch },
        tx,
      );

      expect(result).toStrictEqual({
        restaurant: {
          id: "restaurant-1",
          name: "Nile Grill House",
          email: "contact@nilegrill.example.com",
          phoneNumber: "+201234567890",
          status: "pending",
          createdAt: "2026-12-17T10:00:00.000Z",
        },
        branch: branchResponse,
      });
      expect(repository.createRestaurant).toHaveBeenCalledExactlyOnceWith(
        { userId: "user-1", name: "Nile Grill House", description: null },
        tx,
      );
      expect(repository.createBranch).toHaveBeenCalledExactlyOnceWith("restaurant-1", newBranch, tx);
      expect(repository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", tx);
      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
    });

    it("rethrows a failed branch write, so the caller's transaction rolls back", async () => {
      const { service, tx, repository } = setup();
      const failure = new Error("branch write failed");
      repository.createBranch.mockRejectedValue(failure);

      await expect(
        service.createProfile({ userId: "user-1", name: "Nile Grill House", branch: newBranch }, tx),
      ).rejects.toBe(failure);
      expect(repository.findByUserId).not.toHaveBeenCalled();
    });

    it("fails with a plain (500) error when the new restaurant can't be read back", async () => {
      const { service, tx, repository } = setup();
      repository.findBranches.mockResolvedValue([]);

      await expect(
        service.createProfile({ userId: "user-1", name: "Nile Grill House", branch: newBranch }, tx),
      ).rejects.toThrow("was created but could not be read back");
    });
  });

  describe("findProfileByUserId", () => {
    it("returns the profile with every branch", async () => {
      const { service, repository } = setup();

      const profile = await service.findProfileByUserId("user-1");

      expect(profile?.branches).toStrictEqual([branchResponse]);
      expect(profile?.email).toBe("contact@nilegrill.example.com");
      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1", undefined);
    });

    it("returns null and reads no branches when the user has no restaurant or is soft-deleted", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.findProfileByUserId("user-1")).resolves.toBeNull();
      expect(repository.findBranches).not.toHaveBeenCalled();
    });

    it("returns null and reads no branches when the restaurant comes back without its user", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue({ ...restaurantRow, user: null } as RestaurantWithUserRow);

      await expect(service.findProfileByUserId("user-1")).resolves.toBeNull();
      expect(repository.findBranches).not.toHaveBeenCalled();
    });
  });
});
