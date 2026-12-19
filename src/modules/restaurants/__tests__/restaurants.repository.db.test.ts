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

interface AdminRestaurantSetup {
  readonly tag: string;
  readonly name?: string;
  readonly email?: string;
  readonly status?: "pending" | "approved" | "rejected";
  readonly accountStatus?: "active" | "inactive" | "locked" | "suspended";
  readonly deleted?: boolean;
  readonly createdAt?: string;
  readonly branchCityIds?: readonly string[];
}

const createAdminRestaurant = async (tx: Tx, setup: AdminRestaurantSetup): Promise<string> => {
  const userId = randomUUID();
  const email = setup.email ?? `owner-${userId}@example.com`;
  await tx.orm.identity.User.create({
    id: userId,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
    accountStatus: setup.accountStatus ?? "active",
    deletedAt: setup.deleted ? (new Date().toISOString() as TimestampString<6>) : null,
  });
  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: `${setup.name ?? "Restaurant"} ${setup.tag}` as Varchar<150>,
    status: setup.status ?? "approved",
    ...(setup.createdAt === undefined ? {} : { createdAt: setup.createdAt as TimestampString<6> }),
  });
  for (const [index, cityId] of (setup.branchCityIds ?? []).entries()) {
    await tx.orm.public.RestaurantBranch.create({
      id: randomUUID(),
      restaurantId,
      cityId,
      label: `Branch ${index}` as Varchar<100>,
      street: "1 Test Street",
      latitude: "30.044420" as Numeric<9, 6>,
      longitude: "31.235712" as Numeric<9, 6>,
      isActive: index === 0,
    });
  }
  return restaurantId;
};

const firstPage = { page: 1, limit: 100 };

describe("RestaurantsRepository admin queries (database)", () => {
  describe("findForAdmin", () => {
    it("lists every approval status and leaves out deleted restaurants", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const pending = await createAdminRestaurant(tx, { tag, status: "pending" });
        const approved = await createAdminRestaurant(tx, { tag, status: "approved" });
        const rejected = await createAdminRestaurant(tx, { tag, status: "rejected" });
        const deleted = await createAdminRestaurant(tx, { tag, deleted: true });

        const { rows, totalItems } = await repository.findForAdmin({ search: tag }, firstPage, tx);

        expect(rows.map((row) => row.id).sort()).toEqual([pending, approved, rejected].sort());
        expect(rows.map((row) => row.id)).not.toContain(deleted);
        expect(totalItems).toBe(3);
      });
    });

    it.each(["pending", "approved", "rejected"] as const)("filters by status %s", async (status) => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const match = await createAdminRestaurant(tx, { tag, status });
        await createAdminRestaurant(tx, { tag, status: status === "pending" ? "approved" : "pending" });

        const { rows, totalItems } = await repository.findForAdmin({ search: tag, status }, firstPage, tx);

        expect(rows.map((row) => row.id)).toEqual([match]);
        expect(totalItems).toBe(1);
      });
    });

    it("filters by the owner's account status", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const suspended = await createAdminRestaurant(tx, { tag, accountStatus: "suspended" });
        await createAdminRestaurant(tx, { tag, accountStatus: "active" });

        const { rows } = await repository.findForAdmin({ search: tag, accountStatus: "suspended" }, firstPage, tx);

        expect(rows.map((row) => row.id)).toEqual([suspended]);
      });
    });

    it("filters by a city where the restaurant has any branch, active or not", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const cairo = await createCity(tx);
        const giza = await createCity(tx);
        const activeInCairo = await createAdminRestaurant(tx, { tag, branchCityIds: [cairo] });
        const inactiveInCairo = await createAdminRestaurant(tx, { tag, branchCityIds: [giza, cairo] });
        await createAdminRestaurant(tx, { tag, branchCityIds: [giza] });
        await createAdminRestaurant(tx, { tag });

        const { rows, totalItems } = await repository.findForAdmin({ search: tag, cityId: cairo }, firstPage, tx);

        expect(rows.map((row) => row.id).sort()).toEqual([activeInCairo, inactiveInCairo].sort());
        expect(totalItems).toBe(2);
      });
    });

    it("searches the name and the login email without case", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const byName = await createAdminRestaurant(tx, { tag, name: "Nile Grill" });
        const byEmail = await createAdminRestaurant(tx, { tag: randomUUID(), email: `Owner-${tag}@Example.com` });
        await createAdminRestaurant(tx, { tag: randomUUID() });

        const { rows } = await repository.findForAdmin({ search: tag.toUpperCase() }, firstPage, tx);

        expect(rows.map((row) => row.id).sort()).toEqual([byName, byEmail].sort());
      });
    });

    it("treats % and _ in the search as plain characters", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const literal = await createAdminRestaurant(tx, { tag, name: "100% Halal" });
        await createAdminRestaurant(tx, { tag, name: "100 Halal" });

        const percent = await repository.findForAdmin({ search: `100% Halal ${tag}` }, firstPage, tx);
        const underscore = await repository.findForAdmin({ search: `100_Halal ${tag}` }, firstPage, tx);

        expect(percent.rows.map((row) => row.id)).toEqual([literal]);
        expect(underscore.rows).toEqual([]);
      });
    });

    it("combines filters with AND", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const match = await createAdminRestaurant(tx, { tag, status: "pending", accountStatus: "active" });
        await createAdminRestaurant(tx, { tag, status: "pending", accountStatus: "locked" });
        await createAdminRestaurant(tx, { tag, status: "approved", accountStatus: "active" });

        const { rows } = await repository.findForAdmin(
          { search: tag, status: "pending", accountStatus: "active" },
          firstPage,
          tx,
        );

        expect(rows.map((row) => row.id)).toEqual([match]);
      });
    });

    it("counts every branch and reads only the email, phone and account status of the owner", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const city = await createCity(tx);
        await createAdminRestaurant(tx, { tag, branchCityIds: [city, city, city] });

        const { rows } = await repository.findForAdmin({ search: tag }, firstPage, tx);

        expect(rows[0]?.branches).toBe(3);
        expect(Object.keys(rows[0]?.user ?? {}).sort()).toEqual(["accountStatus", "email", "phoneNumber"]);
      });
    });

    it("sorts newest first", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const older = await createAdminRestaurant(tx, { tag, createdAt: "2026-01-01T00:00:00.000Z" });
        const newer = await createAdminRestaurant(tx, { tag, createdAt: "2026-06-01T00:00:00.000Z" });

        const { rows } = await repository.findForAdmin({ search: tag }, firstPage, tx);

        expect(rows.map((row) => row.id)).toEqual([newer, older]);
      });
    });

    it("pages through restaurants created at the same moment with each one exactly once", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const sameMoment = "2026-03-01T10:00:00.000Z";
        const ids: string[] = [];
        for (let index = 0; index < 7; index += 1) {
          ids.push(await createAdminRestaurant(tx, { tag, createdAt: sameMoment }));
        }

        const seen: string[] = [];
        for (const page of [1, 2, 3]) {
          const { rows, totalItems } = await repository.findForAdmin({ search: tag }, { page, limit: 3 }, tx);
          expect(totalItems).toBe(7);
          seen.push(...rows.map((row) => row.id));
        }

        expect(seen).toHaveLength(7);
        expect([...seen].sort()).toEqual([...ids].sort());
        expect(seen).toEqual([...ids].sort().reverse());
      });
    });

    it("answers an empty page past the end, with the real total", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createAdminRestaurant(tx, { tag });

        const { rows, totalItems } = await repository.findForAdmin({ search: tag }, { page: 5, limit: 20 }, tx);

        expect(rows).toEqual([]);
        expect(totalItems).toBe(1);
      });
    });
  });

  describe("findByIdForAdmin", () => {
    it("returns the restaurant with only the owner's email, phone and account status", async () => {
      await withRollback(async (tx) => {
        const id = await createAdminRestaurant(tx, { tag: randomUUID(), accountStatus: "locked" });

        const found = await repository.findByIdForAdmin(id, tx);

        expect(found?.id).toBe(id);
        expect(found?.user).toMatchObject({ accountStatus: "locked" });
        expect(Object.keys(found?.user ?? {}).sort()).toEqual(["accountStatus", "email", "phoneNumber"]);
      });
    });

    it("returns null for an unknown id and for a deleted restaurant", async () => {
      await withRollback(async (tx) => {
        const deleted = await createAdminRestaurant(tx, { tag: randomUUID(), deleted: true });

        expect(await repository.findByIdForAdmin(randomUUID(), tx)).toBeNull();
        expect(await repository.findByIdForAdmin(deleted, tx)).toBeNull();
      });
    });
  });
});

describe("RestaurantsRepository registration decision (database)", () => {
  describe("setStatusIfPending", () => {
    it("changes a pending restaurant, sets updated_at and returns true", async () => {
      await withRollback(async (tx) => {
        const id = await createAdminRestaurant(tx, { tag: randomUUID(), status: "pending" });

        const changed = await repository.setStatusIfPending(id, "approved", tx);

        const row = await tx.orm.public.Restaurant.where({ id }).first();
        expect(changed).toBe(true);
        expect(row?.status).toBe("approved");
        expect(row?.updatedAt).not.toBeNull();
      });
    });

    it.each(["approved", "rejected"] as const)("changes nothing and returns false for a %s restaurant", async (status) => {
      await withRollback(async (tx) => {
        const id = await createAdminRestaurant(tx, { tag: randomUUID(), status });

        const changed = await repository.setStatusIfPending(id, status === "approved" ? "rejected" : "approved", tx);

        const row = await tx.orm.public.Restaurant.where({ id }).first();
        expect(changed).toBe(false);
        expect(row?.status).toBe(status);
        expect(row?.updatedAt).toBeNull();
      });
    });

    it("changes nothing for a restaurant with no status", async () => {
      await withRollback(async (tx) => {
        const id = await createAdminRestaurant(tx, { tag: randomUUID(), status: "pending" });
        await tx.orm.public.Restaurant.where({ id }).updateAndCount({ status: null });

        expect(await repository.setStatusIfPending(id, "approved", tx)).toBe(false);
        expect((await tx.orm.public.Restaurant.where({ id }).first())?.status).toBeNull();
      });
    });

    it("changes nothing for a deleted restaurant or an unknown id", async () => {
      await withRollback(async (tx) => {
        const deleted = await createAdminRestaurant(tx, { tag: randomUUID(), status: "pending", deleted: true });

        expect(await repository.setStatusIfPending(deleted, "approved", tx)).toBe(false);
        expect(await repository.setStatusIfPending(randomUUID(), "approved", tx)).toBe(false);
        expect((await tx.orm.public.Restaurant.where({ id: deleted }).first())?.status).toBe("pending");
      });
    });

    it("changes only that restaurant", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const target = await createAdminRestaurant(tx, { tag, status: "pending" });
        const other = await createAdminRestaurant(tx, { tag, status: "pending" });

        await repository.setStatusIfPending(target, "rejected", tx);

        expect((await tx.orm.public.Restaurant.where({ id: other }).first())?.status).toBe("pending");
      });
    });
  });

  describe("findSummaryForAdmin", () => {
    it("returns the restaurant with the owner's 3 columns and its branch count, or null when deleted", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const id = await createAdminRestaurant(tx, { tag: randomUUID(), branchCityIds: [city, city] });
        const deleted = await createAdminRestaurant(tx, { tag: randomUUID(), deleted: true });

        const found = await repository.findSummaryForAdmin(id, tx);

        expect(found?.branches).toBe(2);
        expect(Object.keys(found?.user ?? {}).sort()).toEqual(["accountStatus", "email", "phoneNumber"]);
        expect(await repository.findSummaryForAdmin(deleted, tx)).toBeNull();
      });
    });
  });
});
