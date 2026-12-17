import { randomUUID } from "node:crypto";
import type { Numeric, TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { RestaurantsRepository } from "../restaurants.repository.js";

const repository = new RestaurantsRepository(db);

interface RestaurantSetup {
  readonly status?: "pending" | "approved" | "rejected";
  readonly accountStatus?: "active" | "inactive" | "locked" | "suspended";
  readonly deleted?: boolean;
  readonly branch?: "active" | "inactive" | "none";
  readonly cuisines: readonly { readonly name: string; readonly isActive?: boolean }[];
}

const createRestaurant = async (tx: Tx, setup: RestaurantSetup): Promise<void> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `restaurant-${userId}@example.com`,
    normalizedEmail: `RESTAURANT-${userId}@EXAMPLE.COM`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
    accountStatus: setup.accountStatus ?? "active",
    deletedAt: setup.deleted ? (new Date().toISOString() as TimestampString<6>) : null,
  });

  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: `Restaurant ${restaurantId}` as Varchar<150>,
    status: setup.status ?? "approved",
  });

  if ((setup.branch ?? "active") !== "none") {
    const cityId = randomUUID();
    await tx.orm.public.City.create({
      id: cityId,
      name: `City ${cityId}` as Varchar<100>,
      country: "Egypt" as Varchar<100>,
    });
    await tx.orm.public.RestaurantBranch.create({
      id: randomUUID(),
      restaurantId,
      cityId,
      label: "Main" as Varchar<100>,
      street: "1 Test Street",
      latitude: "30.044420" as Numeric<9, 6>,
      longitude: "31.235712" as Numeric<9, 6>,
      isActive: setup.branch !== "inactive",
    });
  }

  for (const cuisine of setup.cuisines) {
    await tx.orm.public.RestaurantCategory.create({
      id: randomUUID(),
      restaurantId,
      name: cuisine.name as Varchar<150>,
      isActive: cuisine.isActive ?? true,
    });
  }
};

const ours = (names: string[], tag: string): string[] => names.filter((name) => name.startsWith(tag));

const createUser = async (tx: Tx, deleted = false): Promise<string> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `owner-${userId}@example.com`,
    normalizedEmail: `owner-${userId}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
    deletedAt: deleted ? (new Date().toISOString() as TimestampString<6>) : null,
  });
  return userId;
};

const createCity = async (tx: Tx, name = `City ${randomUUID()}`): Promise<string> => {
  const cityId = randomUUID();
  await tx.orm.public.City.create({ id: cityId, name: name as Varchar<100>, country: "Egypt" as Varchar<100> });
  return cityId;
};

const newBranch = (cityId: string, label = "Ramses Branch") => ({
  label,
  cityId,
  street: "15 Ramses St",
  latitude: 30.0561,
  longitude: -31.2394,
});

afterAll(async () => {
  await db.close();
});

describe("RestaurantsRepository (database)", () => {
  describe("findPublicCuisineNames", () => {
    it("returns each name once, sorted, even when several restaurants share it", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createRestaurant(tx, { cuisines: [{ name: `${tag} Grills` }, { name: `${tag} Burgers` }] });
        await createRestaurant(tx, { cuisines: [{ name: `${tag} Burgers` }, { name: `${tag} Desserts` }] });

        const names = ours(await repository.findPublicCuisineNames(tx), tag);

        expect(names).toStrictEqual([`${tag} Burgers`, `${tag} Desserts`, `${tag} Grills`]);
      });
    });

    it("leaves out hidden tags", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createRestaurant(tx, {
          cuisines: [{ name: `${tag} Shown` }, { name: `${tag} Hidden`, isActive: false }],
        });

        expect(ours(await repository.findPublicCuisineNames(tx), tag)).toStrictEqual([`${tag} Shown`]);
      });
    });

    it("leaves out restaurants customers can't see", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createRestaurant(tx, { cuisines: [{ name: `${tag} Visible` }] });
        await createRestaurant(tx, { status: "pending", cuisines: [{ name: `${tag} Pending` }] });
        await createRestaurant(tx, { status: "rejected", cuisines: [{ name: `${tag} Rejected` }] });
        await createRestaurant(tx, { accountStatus: "suspended", cuisines: [{ name: `${tag} Suspended` }] });
        await createRestaurant(tx, { deleted: true, cuisines: [{ name: `${tag} Deleted` }] });
        await createRestaurant(tx, { branch: "inactive", cuisines: [{ name: `${tag} Inactive branch` }] });
        await createRestaurant(tx, { branch: "none", cuisines: [{ name: `${tag} No branch` }] });

        expect(ours(await repository.findPublicCuisineNames(tx), tag)).toStrictEqual([`${tag} Visible`]);
      });
    });
  });
  describe("createRestaurant", () => {
    it("inserts a pending restaurant with the contract's defaults", async () => {
      await withRollback(async (tx) => {
        const userId = await createUser(tx);

        const restaurant = await repository.createRestaurant({ userId, name: "Nile Grill House" }, tx);

        expect(restaurant).toMatchObject({
          userId,
          name: "Nile Grill House",
          description: null,
          status: "pending",
          minimumOrderAmount: "0.00",
          deliveryFee: "0.00",
          ratingCount: 0,
          updatedAt: null,
        });
      });
    });
  });

  describe("createBranch", () => {
    it("inserts a closed, active branch and keeps the coordinates exactly", async () => {
      await withRollback(async (tx) => {
        const restaurant = await repository.createRestaurant({ userId: await createUser(tx), name: "Grill" }, tx);
        const cityId = await createCity(tx);

        const branch = await repository.createBranch(restaurant.id, { ...newBranch(cityId), building: "B4" }, tx);

        expect(branch).toMatchObject({
          restaurantId: restaurant.id,
          cityId,
          label: "Ramses Branch",
          building: "B4",
          latitude: "30.056100",
          longitude: "-31.239400",
          availabilityStatus: "closed",
          isActive: true,
        });
      });
    });
  });

  describe("updateProfile", () => {
    it("writes only the sent fields and updated_at, and leaves other restaurants alone", async () => {
      await withRollback(async (tx) => {
        const userId = await createUser(tx);
        const mine = await repository.createRestaurant({ userId, name: "Grill", description: "Old" }, tx);
        const other = await repository.createRestaurant({ userId: await createUser(tx), name: "Other" }, tx);

        await repository.updateProfile(userId, { minimumOrderAmount: 120.5, deliveryFee: 0, estimatedDeliveryTime: 40 }, tx);

        const updated = await tx.orm.public.Restaurant.where({ id: mine.id }).first();
        const untouched = await tx.orm.public.Restaurant.where({ id: other.id }).first();
        expect(updated).toMatchObject({
          name: "Grill",
          description: "Old",
          minimumOrderAmount: "120.50",
          deliveryFee: "0.00",
          estimatedDeliveryTime: 40,
        });
        expect(updated?.updatedAt).not.toBeNull();
        expect(untouched?.updatedAt).toBeNull();
      });
    });

    it("clears the description when it is set to null", async () => {
      await withRollback(async (tx) => {
        const userId = await createUser(tx);
        const restaurant = await repository.createRestaurant({ userId, name: "Grill", description: "Old" }, tx);

        await repository.updateProfile(userId, { name: "New Grill", description: null }, tx);

        const updated = await tx.orm.public.Restaurant.where({ id: restaurant.id }).first();
        expect(updated).toMatchObject({ name: "New Grill", description: null });
      });
    });
  });

  describe("findByUserId", () => {
    it("returns the restaurant with its user's email and phone number only", async () => {
      await withRollback(async (tx) => {
        const userId = await createUser(tx);
        const created = await repository.createRestaurant({ userId, name: "Grill" }, tx);

        const found = await repository.findByUserId(userId, tx);

        expect(found?.id).toBe(created.id);
        expect(Object.keys(found?.user ?? {}).sort()).toStrictEqual(["email", "phoneNumber"]);
        expect(found?.user?.email).toBe(`owner-${userId}@example.com`);
      });
    });

    it("returns null for a soft-deleted user and for a user with no restaurant", async () => {
      await withRollback(async (tx) => {
        const deletedUserId = await createUser(tx, true);
        await repository.createRestaurant({ userId: deletedUserId, name: "Gone" }, tx);
        const plainUserId = await createUser(tx);

        expect(await repository.findByUserId(deletedUserId, tx)).toBeNull();
        expect(await repository.findByUserId(plainUserId, tx)).toBeNull();
      });
    });
  });

  describe("findBranches", () => {
    it("returns only this restaurant's branches, inactive ones too, each with its city", async () => {
      await withRollback(async (tx) => {
        const mine = await repository.createRestaurant({ userId: await createUser(tx), name: "Mine" }, tx);
        const other = await repository.createRestaurant({ userId: await createUser(tx), name: "Other" }, tx);
        const cityId = await createCity(tx, `Giza ${randomUUID()}`);
        const first = await repository.createBranch(mine.id, newBranch(cityId, "First"), tx);
        const second = await repository.createBranch(mine.id, newBranch(cityId, "Second"), tx);
        await tx.orm.public.RestaurantBranch.where({ id: second.id }).updateAndCount({ isActive: false });
        await repository.createBranch(other.id, newBranch(cityId, "Not mine"), tx);

        const branches = await repository.findBranches(mine.id, tx);

        expect(branches.map((branch) => branch.id).sort()).toStrictEqual([first.id, second.id].sort());
        expect(branches[0]?.city).toStrictEqual({ id: cityId, name: expect.stringMatching(/^Giza /), country: "Egypt" });
      });
    });
  });
});
