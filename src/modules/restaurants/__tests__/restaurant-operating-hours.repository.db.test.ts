import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { RestaurantOperatingHoursRepository } from "../restaurant-operating-hours.repository.js";
import { OpenDayNeedsHoursError } from "../restaurants.errors.js";
import type { OperatingHourInput } from "../restaurants.types.js";

const repository = new RestaurantOperatingHoursRepository(db);

const createBranch = async (tx: Tx): Promise<string> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `restaurant-${userId}@example.com`,
    normalizedEmail: `restaurant-${userId}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({ id: restaurantId, userId, name: `Restaurant ${restaurantId}` as Varchar<150> });
  const cityId = randomUUID();
  await tx.orm.public.City.create({ id: cityId, name: `City ${cityId}` as Varchar<100>, country: "Egypt" as Varchar<100> });
  const branchId = randomUUID();
  await tx.orm.public.RestaurantBranch.create({
    id: branchId,
    restaurantId,
    cityId,
    label: "Main" as Varchar<100>,
    street: "15 Ramses St",
    latitude: "30.056100" as never,
    longitude: "31.239400" as never,
  });
  return branchId;
};

const week = (overrides: Partial<OperatingHourInput> = {}): OperatingHourInput[] =>
  [6, 5, 4, 3, 2, 1, 0].map((dayOfWeek) => ({
    dayOfWeek,
    opensAt: "09:00",
    closesAt: "23:00",
    isClosed: false,
    ...overrides,
  }));

const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
};

afterAll(async () => {
  await db.close();
});

describe("RestaurantOperatingHoursRepository (database)", () => {
  describe("createWeek", () => {
    it("saves seven days with the times and no updatedAt, Sunday first", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);

        const created = await repository.createWeek(branchId, week({ opensAt: "12:00", closesAt: "01:30" }), tx);

        expect(created.map((hour) => hour.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(created[0]).toMatchObject({ branchId, opensAt: "12:00:00", closesAt: "01:30:00", isClosed: false, updatedAt: null });
      });
    });

    it("saves a closed day without times", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);

        const created = await repository.createWeek(branchId, week({ opensAt: null, closesAt: null, isClosed: true }), tx);

        expect(created[0]).toMatchObject({ opensAt: null, closesAt: null, isClosed: true });
      });
    });
  });

  describe("findByBranch", () => {
    it("returns only this branch's days, Sunday first", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const otherBranchId = await createBranch(tx);
        await repository.createWeek(branchId, week(), tx);
        await repository.createWeek(otherBranchId, week(), tx);

        const hours = await repository.findByBranch(branchId, tx);

        expect(hours.map((hour) => hour.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(hours.every((hour) => hour.branchId === branchId)).toBe(true);
      });
    });
  });

  describe("deleteByBranch", () => {
    it("deletes only this branch's days", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const otherBranchId = await createBranch(tx);
        await repository.createWeek(branchId, week(), tx);
        await repository.createWeek(otherBranchId, week(), tx);

        const deleted = await repository.deleteByBranch(branchId, tx);

        expect(deleted).toBe(7);
        expect(await repository.findByBranch(branchId, tx)).toEqual([]);
        expect(await repository.findByBranch(otherBranchId, tx)).toHaveLength(7);
      });
    });
  });

  describe("updateOwned", () => {
    it("changes only the sent fields and sets updatedAt", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const [sunday] = await repository.createWeek(branchId, week(), tx);

        const updated = await repository.updateOwned(branchId, sunday?.id ?? "", { opensAt: "10:00" }, tx);

        expect(updated).toMatchObject({ id: sunday?.id, opensAt: "10:00:00", closesAt: "23:00:00", isClosed: false });
        expect(updated?.updatedAt).not.toBeNull();
      });
    });

    it("closes a day and keeps its times", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const [sunday] = await repository.createWeek(branchId, week(), tx);

        const updated = await repository.updateOwned(branchId, sunday?.id ?? "", { isClosed: true }, tx);

        expect(updated).toMatchObject({ opensAt: "09:00:00", closesAt: "23:00:00", isClosed: true });
      });
    });

    it("returns null for a day of another branch and changes nothing", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const otherBranchId = await createBranch(tx);
        const [othersSunday] = await repository.createWeek(otherBranchId, week(), tx);

        const updated = await repository.updateOwned(branchId, othersSunday?.id ?? "", { isClosed: true }, tx);

        expect(updated).toBeNull();
        expect((await repository.findByBranch(otherBranchId, tx))[0]).toMatchObject({ isClosed: false, updatedAt: null });
      });
    });

    it("throws OpenDayNeedsHoursError when the change leaves an open day without a time", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const [sunday] = await repository.createWeek(branchId, week(), tx);

        const error = await rejectionOf(repository.updateOwned(branchId, sunday?.id ?? "", { opensAt: null }, tx));

        expect(error).toBeInstanceOf(OpenDayNeedsHoursError);
      });
    });

    it("throws OpenDayNeedsHoursError when it opens a closed day that has no times", async () => {
      await withRollback(async (tx) => {
        const branchId = await createBranch(tx);
        const [sunday] = await repository.createWeek(branchId, week({ opensAt: null, closesAt: null, isClosed: true }), tx);

        const error = await rejectionOf(repository.updateOwned(branchId, sunday?.id ?? "", { isClosed: false }, tx));

        expect(error).toBeInstanceOf(OpenDayNeedsHoursError);
      });
    });
  });
});
