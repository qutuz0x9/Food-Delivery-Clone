import { describe, expect, it, vi } from "vitest";
import type { Tx, TransactionRunner } from "../../../prisma/db.js";
import type { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import type { RestaurantOperatingHoursRepository } from "../restaurant-operating-hours.repository.js";
import { RestaurantOperatingHoursService } from "../restaurant-operating-hours.service.js";
import {
  BranchNotFoundError,
  OpenDayNeedsHoursError,
  OperatingHourNotFoundError,
  RestaurantNotFoundError,
} from "../restaurants.errors.js";
import type { RestaurantsRepository } from "../restaurants.repository.js";
import type {
  OperatingHourChanges,
  OperatingHourInput,
  OperatingHourRow,
  RestaurantWithUserRow,
} from "../restaurants.types.js";

const hourRow = (dayOfWeek: number, overrides: Partial<Record<keyof OperatingHourRow, unknown>> = {}) =>
  ({
    id: `hour-${dayOfWeek}`,
    branchId: "branch-1",
    dayOfWeek,
    opensAt: "09:00:00",
    closesAt: "23:00:00",
    isClosed: false,
    createdAt: "2026-12-20 10:00:00",
    updatedAt: null,
    ...overrides,
  }) as unknown as OperatingHourRow;

const week: OperatingHourInput[] = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek,
  opensAt: "09:00",
  closesAt: "23:00",
  isClosed: false,
}));

const setup = () => {
  const tx = { name: "tx" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (tx: Tx) => Promise<unknown>) => callback(tx)) };
  const hoursRepository = {
    findByBranch: vi.fn(async (_branchId: string): Promise<OperatingHourRow[]> => [hourRow(0), hourRow(1)]),
    deleteByBranch: vi.fn(async (_branchId: string, _tx: Tx): Promise<number> => 7),
    createWeek: vi.fn(
      async (_branchId: string, days: readonly OperatingHourInput[], _tx: Tx): Promise<OperatingHourRow[]> =>
        days.map((day) => hourRow(day.dayOfWeek, { id: `new-${day.dayOfWeek}` })),
    ),
    updateOwned: vi.fn(
      async (_branchId: string, _id: string, _changes: OperatingHourChanges): Promise<OperatingHourRow | null> =>
        hourRow(1, { opensAt: "10:00:00" }),
    ),
  };
  const branchesRepository = {
    isOwned: vi.fn(async (_restaurantId: string, _branchId: string): Promise<boolean> => true),
    lockOwned: vi.fn(async (_restaurantId: string, _branchId: string, _tx: Tx): Promise<boolean> => true),
  };
  const restaurantsRepository = {
    findByUserId: vi.fn(
      async (_userId: string): Promise<RestaurantWithUserRow | null> =>
        ({ id: "restaurant-1" }) as unknown as RestaurantWithUserRow,
    ),
  };
  const service = new RestaurantOperatingHoursService(
    db as unknown as TransactionRunner,
    hoursRepository as unknown as RestaurantOperatingHoursRepository,
    branchesRepository as unknown as RestaurantBranchesRepository,
    restaurantsRepository as unknown as RestaurantsRepository,
  );
  return { service, tx, db, hoursRepository, branchesRepository, restaurantsRepository };
};

describe("RestaurantOperatingHoursService", () => {
  describe("list", () => {
    it("checks the branch through the caller's restaurant, then maps its hours", async () => {
      const { service, branchesRepository, hoursRepository } = setup();

      const result = await service.list("user-1", "branch-1");

      expect(branchesRepository.isOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-1");
      expect(hoursRepository.findByBranch).toHaveBeenCalledExactlyOnceWith("branch-1");
      expect(result).toStrictEqual([
        { id: "hour-0", dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00", isClosed: false },
        { id: "hour-1", dayOfWeek: 1, opensAt: "09:00", closesAt: "23:00", isClosed: false },
      ]);
    });

    it("throws BranchNotFoundError for a branch that isn't the caller's, and never reads hours", async () => {
      const { service, branchesRepository, hoursRepository } = setup();
      branchesRepository.isOwned.mockResolvedValueOnce(false);

      await expect(service.list("user-1", "branch-2")).rejects.toThrow(BranchNotFoundError);

      expect(hoursRepository.findByBranch).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and never checks the branch", async () => {
      const { service, restaurantsRepository, branchesRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.list("user-1", "branch-1")).rejects.toThrow(RestaurantNotFoundError);

      expect(branchesRepository.isOwned).not.toHaveBeenCalled();
    });
  });

  describe("replaceWeek", () => {
    it("locks the branch, deletes the old week and creates the new one, all with the transaction", async () => {
      const { service, tx, branchesRepository, hoursRepository } = setup();

      const result = await service.replaceWeek("user-1", "branch-1", { operatingHours: week });

      expect(branchesRepository.lockOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "branch-1", tx);
      expect(hoursRepository.deleteByBranch).toHaveBeenCalledExactlyOnceWith("branch-1", tx);
      expect(hoursRepository.createWeek).toHaveBeenCalledExactlyOnceWith("branch-1", week, tx);
      expect(result.map((hour) => hour.id)).toEqual(["new-0", "new-1", "new-2", "new-3", "new-4", "new-5", "new-6"]);
    });

    it("locks before it deletes", async () => {
      const { service, branchesRepository, hoursRepository } = setup();

      await service.replaceWeek("user-1", "branch-1", { operatingHours: week });

      expect(branchesRepository.lockOwned.mock.invocationCallOrder[0]).toBeLessThan(
        hoursRepository.deleteByBranch.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("throws BranchNotFoundError when the lock finds no branch of the caller, and writes nothing", async () => {
      const { service, branchesRepository, hoursRepository } = setup();
      branchesRepository.lockOwned.mockResolvedValueOnce(false);

      await expect(service.replaceWeek("user-1", "branch-2", { operatingHours: week })).rejects.toThrow(BranchNotFoundError);

      expect(hoursRepository.deleteByBranch).not.toHaveBeenCalled();
      expect(hoursRepository.createWeek).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError without a restaurant profile, and opens no transaction", async () => {
      const { service, db, restaurantsRepository } = setup();
      restaurantsRepository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.replaceWeek("user-1", "branch-1", { operatingHours: week })).rejects.toThrow(
        RestaurantNotFoundError,
      );

      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("updateOne", () => {
    it("updates only the sent fields of a day of the caller's branch", async () => {
      const { service, hoursRepository } = setup();

      const result = await service.updateOne("user-1", "branch-1", "hour-1", { opensAt: "10:00" });

      expect(hoursRepository.updateOwned).toHaveBeenCalledExactlyOnceWith("branch-1", "hour-1", { opensAt: "10:00" });
      expect(result).toStrictEqual({ id: "hour-1", dayOfWeek: 1, opensAt: "10:00", closesAt: "23:00", isClosed: false });
    });

    it("passes a null time on as a change", async () => {
      const { service, hoursRepository } = setup();

      await service.updateOne("user-1", "branch-1", "hour-1", { opensAt: null, isClosed: true });

      expect(hoursRepository.updateOwned).toHaveBeenCalledExactlyOnceWith("branch-1", "hour-1", {
        opensAt: null,
        isClosed: true,
      });
    });

    it("throws OperatingHourNotFoundError when no day of this branch has the id", async () => {
      const { service, hoursRepository } = setup();
      hoursRepository.updateOwned.mockResolvedValueOnce(null);

      await expect(service.updateOne("user-1", "branch-1", "hour-9", { isClosed: true })).rejects.toThrow(
        OperatingHourNotFoundError,
      );
    });

    it("throws BranchNotFoundError for a branch that isn't the caller's, and never updates", async () => {
      const { service, branchesRepository, hoursRepository } = setup();
      branchesRepository.isOwned.mockResolvedValueOnce(false);

      await expect(service.updateOne("user-1", "branch-2", "hour-1", { isClosed: true })).rejects.toThrow(
        BranchNotFoundError,
      );

      expect(hoursRepository.updateOwned).not.toHaveBeenCalled();
    });

    it("lets OpenDayNeedsHoursError from the repository through", async () => {
      const { service, hoursRepository } = setup();
      hoursRepository.updateOwned.mockRejectedValueOnce(new OpenDayNeedsHoursError());

      await expect(service.updateOne("user-1", "branch-1", "hour-1", { isClosed: false })).rejects.toThrow(
        OpenDayNeedsHoursError,
      );
    });
  });
});
