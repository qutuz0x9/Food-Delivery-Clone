import { describe, expect, it, vi } from "vitest";
import type { CitiesService } from "../../cities/index.js";
import type { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import { RestaurantBranchesService } from "../restaurant-branches.service.js";
import { BranchCityNotAvailableError, BranchNotFoundError, RestaurantNotFoundError } from "../restaurants.errors.js";
import type { RestaurantsRepository } from "../restaurants.repository.js";
import type {
  BranchChanges,
  BranchRow,
  BranchWithCityRow,
  NewBranch,
  RestaurantWithUserRow,
} from "../restaurants.types.js";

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
  createdAt: "2026-12-20 10:00:00",
  updatedAt: null,
  city: { id: "city-1", name: "Cairo", country: "Egypt" },
} as unknown as BranchWithCityRow;

const newBranch: NewBranch = {
  label: "Ramses Branch",
  cityId: "city-1",
  street: "15 Ramses St",
  latitude: 30.0561,
  longitude: 31.2394,
};

const setup = () => {
  const branchesRepository = {
    findOwned: vi.fn(async (_restaurantId: string, _branchId: string): Promise<BranchWithCityRow | null> => branchRow),
    findAllOwned: vi.fn(async (_restaurantId: string): Promise<BranchWithCityRow[]> => [branchRow]),
    create: vi.fn(async (_restaurantId: string, _data: NewBranch): Promise<BranchRow> => branchRow),
    updateOwned: vi.fn(async (_restaurantId: string, _branchId: string, _changes: BranchChanges): Promise<number> => 1),
  };
  const restaurantsRepository = {
    findByUserId: vi.fn(
      async (_userId: string): Promise<RestaurantWithUserRow | null> =>
        ({ id: "restaurant-1" }) as unknown as RestaurantWithUserRow,
    ),
  };
  const citiesService = { isActive: vi.fn(async (_cityId: string): Promise<boolean> => true) };
  const service = new RestaurantBranchesService(
    branchesRepository as unknown as RestaurantBranchesRepository,
    restaurantsRepository as unknown as RestaurantsRepository,
    citiesService as unknown as CitiesService,
  );
  return { service, branchesRepository, restaurantsRepository, citiesService };
};

describe("RestaurantBranchesService", () => {
  describe("list", () => {
    it("lists the caller's branches through its restaurant id and maps them", async () => {
      const { service, branchesRepository } = setup();

      const result = await service.list("user-1");

      expect(branchesRepository.findAllOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1");
      expect(result).toMatchObject([{ id: "branch-1", city: { name: "Cairo" }, latitude: 30.0561 }]);
    });
  });

  describe("createOne", () => {
    it("creates the branch for the caller's restaurant and returns it read back", async () => {
      const { service, branchesRepository, citiesService } = setup();

      const result = await service.createOne("user-1", newBranch);

      expect(citiesService.isActive).toHaveBeenCalledExactlyOnceWith("city-1");
      expect(branchesRepository.create).toHaveBeenCalledExactlyOnceWith("restaurant-1", newBranch);
      expect(branchesRepository.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-1");
      expect(result).toMatchObject({ id: "branch-1", availabilityStatus: "closed", isActive: true });
    });

    it("throws BranchCityNotAvailableError on cityId and creates nothing for an inactive city", async () => {
      const { service, branchesRepository, citiesService } = setup();
      citiesService.isActive.mockResolvedValue(false);

      const rejection = service.createOne("user-1", newBranch);

      await expect(rejection).rejects.toBeInstanceOf(BranchCityNotAvailableError);
      await expect(rejection).rejects.toMatchObject({ fields: { cityId: "City not found or not active" } });
      expect(branchesRepository.create).not.toHaveBeenCalled();
    });
  });

  describe("getOne", () => {
    it("throws BranchNotFoundError when the branch isn't the caller's", async () => {
      const { service, branchesRepository } = setup();
      branchesRepository.findOwned.mockResolvedValue(null);

      await expect(service.getOne("user-1", "branch-9")).rejects.toBeInstanceOf(BranchNotFoundError);
      expect(branchesRepository.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-9");
    });
  });

  describe("updateOne", () => {
    it("updates only the sent fields and returns the branch read back", async () => {
      const { service, branchesRepository, citiesService } = setup();

      await service.updateOne("user-1", "branch-1", { street: "20 Ramses St", isActive: false });

      expect(citiesService.isActive).not.toHaveBeenCalled();
      expect(branchesRepository.updateOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-1", {
        street: "20 Ramses St",
        isActive: false,
      });
      expect(branchesRepository.findOwned).toHaveBeenCalledTimes(2);
    });

    it("throws BranchNotFoundError before any city check or write when the branch isn't the caller's", async () => {
      const { service, branchesRepository, citiesService } = setup();
      branchesRepository.findOwned.mockResolvedValue(null);

      await expect(service.updateOne("user-1", "branch-9", { cityId: "city-2" })).rejects.toBeInstanceOf(
        BranchNotFoundError,
      );
      expect(citiesService.isActive).not.toHaveBeenCalled();
      expect(branchesRepository.updateOwned).not.toHaveBeenCalled();
    });

    it("checks a changed city and refuses an inactive one without writing", async () => {
      const { service, branchesRepository, citiesService } = setup();
      citiesService.isActive.mockResolvedValue(false);

      await expect(service.updateOne("user-1", "branch-1", { cityId: "city-2" })).rejects.toBeInstanceOf(
        BranchCityNotAvailableError,
      );
      expect(citiesService.isActive).toHaveBeenCalledExactlyOnceWith("city-2");
      expect(branchesRepository.updateOwned).not.toHaveBeenCalled();
    });

    it("doesn't re-check the city when the branch keeps it, even if it was deactivated", async () => {
      const { service, branchesRepository, citiesService } = setup();
      citiesService.isActive.mockResolvedValue(false);

      await service.updateOne("user-1", "branch-1", { cityId: "city-1", label: "Main" });

      expect(citiesService.isActive).not.toHaveBeenCalled();
      expect(branchesRepository.updateOwned).toHaveBeenCalledOnce();
    });

    it("throws BranchNotFoundError when the update changed no row", async () => {
      const { service, branchesRepository } = setup();
      branchesRepository.updateOwned.mockResolvedValue(0);

      await expect(service.updateOne("user-1", "branch-1", { label: "Main" })).rejects.toBeInstanceOf(
        BranchNotFoundError,
      );
    });
  });

  describe("setAvailability", () => {
    it("changes only the availability of the caller's branch and answers its id and status", async () => {
      const { service, branchesRepository } = setup();

      const result = await service.setAvailability("user-1", "branch-1", { availabilityStatus: "busy" });

      expect(branchesRepository.updateOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-1", {
        availabilityStatus: "busy",
      });
      expect(result).toStrictEqual({ branchId: "branch-1", availabilityStatus: "busy" });
    });

    it("throws BranchNotFoundError when no row of the caller's matched", async () => {
      const { service, branchesRepository } = setup();
      branchesRepository.updateOwned.mockResolvedValue(0);

      await expect(service.setAvailability("user-1", "branch-9", { availabilityStatus: "open" })).rejects.toBeInstanceOf(
        BranchNotFoundError,
      );
    });
  });

  describe("without a restaurant profile", () => {
    it.each([
      ["list", (s: RestaurantBranchesService) => s.list("user-9")],
      ["createOne", (s: RestaurantBranchesService) => s.createOne("user-9", newBranch)],
      ["getOne", (s: RestaurantBranchesService) => s.getOne("user-9", "branch-1")],
      ["updateOne", (s: RestaurantBranchesService) => s.updateOne("user-9", "branch-1", { label: "Main" })],
      ["setAvailability", (s: RestaurantBranchesService) => s.setAvailability("user-9", "branch-1", { availabilityStatus: "open" })],
    ])("%s throws RestaurantNotFoundError and touches no branch", async (_name, call) => {
      const { service, branchesRepository, restaurantsRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValue(null);

      await expect(call(service)).rejects.toBeInstanceOf(RestaurantNotFoundError);
      expect(branchesRepository.findOwned).not.toHaveBeenCalled();
      expect(branchesRepository.findAllOwned).not.toHaveBeenCalled();
      expect(branchesRepository.create).not.toHaveBeenCalled();
      expect(branchesRepository.updateOwned).not.toHaveBeenCalled();
    });
  });
});
