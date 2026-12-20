import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import { BranchLabelInUseError } from "../restaurants.errors.js";
import type { NewBranch } from "../restaurants.types.js";

const repository = new RestaurantBranchesRepository(db);

const createRestaurant = async (tx: Tx): Promise<string> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `restaurant-${userId}@example.com`,
    normalizedEmail: `restaurant-${userId}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: `Restaurant ${restaurantId}` as Varchar<150>,
    status: "approved",
  });
  return restaurantId;
};

const createCity = async (tx: Tx): Promise<string> => {
  const cityId = randomUUID();
  await tx.orm.public.City.create({ id: cityId, name: `City ${cityId}` as Varchar<100>, country: "Egypt" as Varchar<100> });
  return cityId;
};

const newBranch = (cityId: string, overrides: Partial<NewBranch> = {}): NewBranch => ({
  label: `Branch ${randomUUID()}`,
  cityId,
  street: "15 Ramses St",
  building: "Building 4",
  latitude: 30.0561,
  longitude: 31.2394,
  ...overrides,
});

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

describe("RestaurantBranchesRepository (database)", () => {
  describe("create", () => {
    it("saves the branch closed and active, with the coordinates and no updatedAt", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cityId = await createCity(tx);

        const branch = await repository.create(restaurantId, newBranch(cityId, { label: "Ramses Branch" }), tx);

        expect(branch).toMatchObject({
          restaurantId,
          cityId,
          label: "Ramses Branch",
          availabilityStatus: "closed",
          isActive: true,
          updatedAt: null,
        });
        expect(Number(branch.latitude)).toBe(30.0561);
      });
    });

    it("lets two restaurants use the same label, and a label that differs only in case", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const first = await createRestaurant(tx);
        const second = await createRestaurant(tx);
        await repository.create(first, newBranch(cityId, { label: "Main" }), tx);

        await repository.create(second, newBranch(cityId, { label: "Main" }), tx);
        await repository.create(first, newBranch(cityId, { label: "main" }), tx);

        expect(await repository.findAllOwned(first, tx)).toHaveLength(2);
      });
    });

    it("throws BranchLabelInUseError when the restaurant already has the label", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cityId = await createCity(tx);
        await repository.create(restaurantId, newBranch(cityId, { label: "Main" }), tx);

        const error = await rejectionOf(repository.create(restaurantId, newBranch(cityId, { label: "Main" }), tx));

        expect(error).toBeInstanceOf(BranchLabelInUseError);
      });
    });
  });

  describe("findOwned", () => {
    it("returns the branch with its city for its own restaurant only", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const branch = await repository.create(owner, newBranch(cityId), tx);

        const found = await repository.findOwned(owner, branch.id, tx);

        expect(found?.city).toStrictEqual({ id: cityId, name: `City ${cityId}`, country: "Egypt" });
        expect(await repository.findOwned(other, branch.id, tx)).toBeNull();
        expect(await repository.findOwned(owner, randomUUID(), tx)).toBeNull();
      });
    });
  });

  describe("findAllOwned", () => {
    it("lists only the restaurant's branches, inactive ones included, oldest first", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const older = await repository.create(owner, newBranch(cityId), tx);
        await tx.orm.public.RestaurantBranch.where({ id: older.id }).update({
          isActive: false,
          createdAt: "2026-01-01 00:00:00" as TimestampString<6>,
        });
        const newer = await repository.create(owner, newBranch(cityId), tx);
        await repository.create(other, newBranch(cityId), tx);

        const branches = await repository.findAllOwned(owner, tx);

        expect(branches.map((branch) => branch.id)).toEqual([older.id, newer.id]);
        expect(branches[0]?.isActive).toBe(false);
      });
    });
  });

  describe("updateOwned", () => {
    it("changes only the sent fields, sets updatedAt and answers 1", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const branch = await repository.create(restaurantId, newBranch(await createCity(tx)), tx);

        const count = await repository.updateOwned(restaurantId, branch.id, { building: null, isActive: false }, tx);

        const row = await repository.findOwned(restaurantId, branch.id, tx);
        expect(count).toBe(1);
        expect(row).toMatchObject({ building: null, isActive: false, street: "15 Ramses St", availabilityStatus: "closed" });
        expect(row?.updatedAt).not.toBeNull();
      });
    });

    it("answers 0 and changes nothing for another restaurant's branch", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const branch = await repository.create(owner, newBranch(cityId), tx);

        const count = await repository.updateOwned(other, branch.id, { availabilityStatus: "open", label: "Hijacked" }, tx);

        const row = await repository.findOwned(owner, branch.id, tx);
        expect(count).toBe(0);
        expect(row).toMatchObject({ availabilityStatus: "closed", label: branch.label, updatedAt: null });
      });
    });

    it("throws BranchLabelInUseError when renaming to a label the restaurant already uses", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cityId = await createCity(tx);
        await repository.create(restaurantId, newBranch(cityId, { label: "Main" }), tx);
        const second = await repository.create(restaurantId, newBranch(cityId, { label: "Second" }), tx);

        const error = await rejectionOf(repository.updateOwned(restaurantId, second.id, { label: "Main" }, tx));

        expect(error).toBeInstanceOf(BranchLabelInUseError);
      });
    });
  });

  describe("isOwned", () => {
    it("is true for the restaurant's own branch and false for another restaurant's", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const branch = await repository.create(owner, newBranch(cityId), tx);

        const own = await repository.isOwned(owner, branch.id, tx);
        const foreign = await repository.isOwned(other, branch.id, tx);

        expect(own).toBe(true);
        expect(foreign).toBe(false);
      });
    });
  });

  describe("lockOwned", () => {
    it("is true for the restaurant's own branch and false for another restaurant's", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const branch = await repository.create(owner, newBranch(cityId), tx);

        const own = await repository.lockOwned(owner, branch.id, tx);
        const foreign = await repository.lockOwned(other, branch.id, tx);

        expect(own).toBe(true);
        expect(foreign).toBe(false);
      });
    });
  });
});
