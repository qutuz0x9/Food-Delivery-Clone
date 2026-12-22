import { randomUUID } from "node:crypto";
import type { Numeric, TimeString, TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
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
  describe("findLogo and updateLogo", () => {
    it("saves the key on this restaurant only, and sets updatedAt", async () => {
      await withRollback(async (tx) => {
        const mine = await repository.createRestaurant({ userId: await createUser(tx), name: "Mine" }, tx);
        const other = await repository.createRestaurant({ userId: await createUser(tx), name: "Other" }, tx);

        await repository.updateLogo(mine.id, "restaurants/mine/logo/a.png", tx);

        const row = await tx.orm.public.Restaurant.where({ id: mine.id }).first();
        expect(await repository.findLogo(mine.id, tx)).toBe("restaurants/mine/logo/a.png");
        expect(row?.updatedAt).not.toBeNull();
        expect(await repository.findLogo(other.id, tx)).toBeNull();
      });
    });
  });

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

describe("RestaurantsRepository public browse and detail (database)", () => {
    interface PublicBranchFixture {
      readonly cityId: string;
      readonly label: string;
      readonly availabilityStatus?: "open" | "closed" | "busy";
      readonly isActive?: boolean;
      readonly hours?: readonly {
        readonly dayOfWeek: number;
        readonly opensAt?: string | null;
        readonly closesAt?: string | null;
        readonly isClosed?: boolean;
      }[];
    }

    interface PublicPromoFixture {
      readonly title: string;
      readonly discountType?: "percentage" | "fixed" | "free_shipping" | "buy_one_get_one";
      readonly discountValue?: string;
      readonly startsAt: Date;
      readonly endsAt: Date;
      readonly isActive?: boolean;
    }

    interface PublicRestaurantFixture {
      readonly name: string;
      readonly status?: "pending" | "approved" | "rejected" | null;
      readonly accountStatus?: "active" | "inactive" | "locked" | "suspended";
      readonly deleted?: boolean;
      readonly ratingAverage?: string;
      readonly ratingCount?: number;
      readonly deliveryFee?: string;
      readonly estimatedDeliveryTime?: number | null;
      readonly branches?: readonly PublicBranchFixture[];
      readonly cuisines?: readonly { readonly name: string; readonly isActive?: boolean }[];
      readonly promotions?: readonly PublicPromoFixture[];
    }

    const createPublicRestaurant = async (tx: Tx, fixture: PublicRestaurantFixture): Promise<string> => {
      const userId = randomUUID();
      await tx.orm.identity.User.create({
        id: userId,
        email: `pub-${userId}@example.com`,
        normalizedEmail: `pub-${userId}@example.com`,
        passwordHash: "scrypt$salt$hash",
        phoneNumber: `+2015${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
        accountStatus: fixture.accountStatus ?? "active",
        deletedAt: fixture.deleted ? (new Date().toISOString() as TimestampString<6>) : null,
      });

      const restaurantId = randomUUID();
      await tx.orm.public.Restaurant.create({
        id: restaurantId,
        userId,
        name: fixture.name as Varchar<150>,
        status: fixture.status === undefined ? "approved" : fixture.status,
        ratingAverage: (fixture.ratingAverage ?? "0.00") as Numeric<3, 2>,
        ratingCount: fixture.ratingCount ?? 0,
        deliveryFee: (fixture.deliveryFee ?? "0.00") as Numeric<10, 2>,
        estimatedDeliveryTime: fixture.estimatedDeliveryTime === undefined ? null : fixture.estimatedDeliveryTime,
      });

      for (const branch of fixture.branches ?? []) {
        const branchId = randomUUID();
        await tx.orm.public.RestaurantBranch.create({
          id: branchId,
          restaurantId,
          cityId: branch.cityId,
          label: branch.label as Varchar<100>,
          street: "10 Nile St",
          latitude: "30.044420" as Numeric<9, 6>,
          longitude: "31.235712" as Numeric<9, 6>,
          availabilityStatus: branch.availabilityStatus ?? "open",
          isActive: branch.isActive ?? true,
        });
        for (const hour of branch.hours ?? []) {
          await tx.orm.public.RestaurantOperatingHour.create({
            id: randomUUID(),
            branchId,
            dayOfWeek: hour.dayOfWeek,
            opensAt: (hour.opensAt ?? null) as TimeString<6> | null,
            closesAt: (hour.closesAt ?? null) as TimeString<6> | null,
            isClosed: hour.isClosed ?? false,
          });
        }
      }

      for (const cuisine of fixture.cuisines ?? []) {
        await tx.orm.public.RestaurantCategory.create({
          id: randomUUID(),
          restaurantId,
          name: cuisine.name as Varchar<150>,
          isActive: cuisine.isActive ?? true,
        });
      }

      for (const promo of fixture.promotions ?? []) {
        await tx.orm.public.RestaurantPromotion.create({
          id: randomUUID(),
          restaurantId,
          title: promo.title,
          discountType: promo.discountType ?? "percentage",
          discountValue: (promo.discountValue ?? "15.00") as Numeric<10, 2>,
          startsAt: promo.startsAt.toISOString() as TimestampString<6>,
          endsAt: promo.endsAt.toISOString() as TimestampString<6>,
          isActive: promo.isActive ?? true,
        });
      }

      return restaurantId;
    };

    describe("findPublic", () => {
      it("includes only approved restaurants with an active non-deleted account and an active branch", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const tag = randomUUID();
          const visible = await createPublicRestaurant(tx, {
            name: `${tag} Visible`,
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} Pending`,
            status: "pending",
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} Rejected`,
            status: "rejected",
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} NullStatus`,
            status: null,
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} Suspended`,
            accountStatus: "suspended",
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} Deleted`,
            deleted: true,
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} InactiveBranch`,
            branches: [{ cityId, label: "Main", isActive: false }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} NoBranch`,
            branches: [],
          });

          const { rows, totalItems } = await repository.findPublic(
            { search: tag, sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );

          expect(totalItems).toBe(1);
          expect(rows.map((row) => row.restaurant.id)).toStrictEqual([visible]);
        });
      });

      it("deduplicates multi-branch restaurants, scopes branches to cityId, and enforces same-branch availability", async () => {
        await withRollback(async (tx) => {
          const cairo = await createCity(tx, `Cairo-${randomUUID()}`);
          const alex = await createCity(tx, `Alex-${randomUUID()}`);
          const tag = randomUUID();

          const matching = await createPublicRestaurant(tx, {
            name: `${tag} Matching`,
            branches: [
              { cityId: cairo, label: "Cairo Open", availabilityStatus: "open", isActive: true },
              { cityId: cairo, label: "Cairo Closed", availabilityStatus: "closed", isActive: true },
              { cityId: cairo, label: "Cairo Inactive", availabilityStatus: "open", isActive: false },
              { cityId: alex, label: "Alex Open", availabilityStatus: "open", isActive: true },
            ],
          });

          await createPublicRestaurant(tx, {
            name: `${tag} SplitMismatch`,
            branches: [
              { cityId: cairo, label: "Cairo Closed", availabilityStatus: "closed", isActive: true },
              { cityId: alex, label: "Alex Open", availabilityStatus: "open", isActive: true },
            ],
          });

          const { rows, totalItems } = await repository.findPublic(
            { search: tag, cityId: cairo, availabilityStatus: "open", sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );

          expect(totalItems).toBe(1);
          expect(rows.map((row) => row.restaurant.id)).toStrictEqual([matching]);
          expect(rows[0]?.branches.map((branch) => branch.label).sort()).toStrictEqual(["Cairo Closed", "Cairo Open"]);
        });
      });

      it("filters by cuisine (case-insensitive exact, active only) and escapes LIKE wildcards in search and cuisine", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const tag = randomUUID();
          const grills = await createPublicRestaurant(tx, {
            name: `${tag} 100% Grill_House`,
            branches: [{ cityId, label: "Main" }],
            cuisines: [
              { name: "Grills", isActive: true },
              { name: "HiddenTag", isActive: false },
            ],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} 1000 GrillXHouse`,
            branches: [{ cityId, label: "Main" }],
            cuisines: [{ name: "Grills Express", isActive: true }],
          });

          const byCuisine = await repository.findPublic(
            { search: tag, cuisine: "grills", sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );
          expect(byCuisine.rows.map((row) => row.restaurant.id)).toStrictEqual([grills]);
          expect(byCuisine.rows[0]?.cuisines).toStrictEqual(["Grills"]);

          const byInactiveCuisine = await repository.findPublic(
            { search: tag, cuisine: "HiddenTag", sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );
          expect(byInactiveCuisine.totalItems).toBe(0);

          const byWildcardSearch = await repository.findPublic(
            { search: `${tag} 100% Grill_`, sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );
          expect(byWildcardSearch.rows.map((row) => row.restaurant.id)).toStrictEqual([grills]);
        });
      });

      it("filters by minRating and maxDeliveryFee inclusively", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const tag = randomUUID();
          const boundary = await createPublicRestaurant(tx, {
            name: `${tag} Boundary`,
            ratingAverage: "4.00",
            deliveryFee: "30.00",
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} LowRating`,
            ratingAverage: "3.99",
            deliveryFee: "10.00",
            branches: [{ cityId, label: "Main" }],
          });
          await createPublicRestaurant(tx, {
            name: `${tag} HighFee`,
            ratingAverage: "4.90",
            deliveryFee: "30.01",
            branches: [{ cityId, label: "Main" }],
          });

          const { rows, totalItems } = await repository.findPublic(
            { search: tag, minRating: 4, maxDeliveryFee: 30, sort: "rating_desc" },
            { page: 1, limit: 20 },
            tx,
          );

          expect(totalItems).toBe(1);
          expect(rows.map((row) => row.restaurant.id)).toStrictEqual([boundary]);
        });
      });

      it("sorts by all 4 options with NULLS LAST and paginates accurately even past the last page", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const tag = randomUUID();
          const a = await createPublicRestaurant(tx, {
            name: `${tag} Alpha`,
            ratingAverage: "4.50",
            ratingCount: 10,
            deliveryFee: "25.00",
            estimatedDeliveryTime: 40,
            branches: [{ cityId, label: "Main" }],
          });
          const b = await createPublicRestaurant(tx, {
            name: `${tag} Beta`,
            ratingAverage: "4.50",
            ratingCount: 50,
            deliveryFee: "10.00",
            estimatedDeliveryTime: null,
            branches: [{ cityId, label: "Main" }],
          });
          const c = await createPublicRestaurant(tx, {
            name: `${tag} Gamma`,
            ratingAverage: "4.90",
            ratingCount: 5,
            deliveryFee: "15.00",
            estimatedDeliveryTime: 20,
            branches: [{ cityId, label: "Main" }],
          });

          const byRating = await repository.findPublic(
            { search: tag, sort: "rating_desc" },
            { page: 1, limit: 10 },
            tx,
          );
          expect(byRating.rows.map((r) => r.restaurant.id)).toStrictEqual([c, b, a]);

          const byTime = await repository.findPublic(
            { search: tag, sort: "delivery_time_asc" },
            { page: 1, limit: 10 },
            tx,
          );
          expect(byTime.rows.map((r) => r.restaurant.id)).toStrictEqual([c, a, b]);

          const byFee = await repository.findPublic(
            { search: tag, sort: "delivery_fee_asc" },
            { page: 1, limit: 10 },
            tx,
          );
          expect(byFee.rows.map((r) => r.restaurant.id)).toStrictEqual([b, c, a]);

          const byName = await repository.findPublic(
            { search: tag, sort: "name_asc" },
            { page: 1, limit: 10 },
            tx,
          );
          expect(byName.rows.map((r) => r.restaurant.id)).toStrictEqual([a, b, c]);

          const page2 = await repository.findPublic(
            { search: tag, sort: "name_asc" },
            { page: 2, limit: 2 },
            tx,
          );
          expect(page2.totalItems).toBe(3);
          expect(page2.rows.map((r) => r.restaurant.id)).toStrictEqual([c]);

          const pastEnd = await repository.findPublic(
            { search: tag, sort: "name_asc" },
            { page: 5, limit: 2 },
            tx,
          );
          expect(pastEnd.totalItems).toBe(3);
          expect(pastEnd.rows).toStrictEqual([]);
        });
      });
    });

    describe("findPublicById", () => {
      it("returns active branches with sorted hours, active cuisines, and only currently active promotions", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const now = Date.now();
          const dayMs = 24 * 60 * 60 * 1000;
          const id = await createPublicRestaurant(tx, {
            name: `Detail ${randomUUID()}`,
            branches: [
              {
                cityId,
                label: "Active Branch",
                isActive: true,
                hours: [
                  { dayOfWeek: 2, opensAt: "10:00:00", closesAt: "22:00:00" },
                  { dayOfWeek: 0, opensAt: "09:00:00", closesAt: "23:00:00" },
                ],
              },
              { cityId, label: "Inactive Branch", isActive: false },
            ],
            cuisines: [
              { name: "Mezze", isActive: true },
              { name: "Grills", isActive: true },
              { name: "InactiveCuisine", isActive: false },
            ],
            promotions: [
              { title: "Active Promo", startsAt: new Date(now - dayMs), endsAt: new Date(now + dayMs), isActive: true },
              { title: "Expired Promo", startsAt: new Date(now - 2 * dayMs), endsAt: new Date(now - dayMs), isActive: true },
              { title: "Future Promo", startsAt: new Date(now + dayMs), endsAt: new Date(now + 2 * dayMs), isActive: true },
              { title: "Inactive Promo", startsAt: new Date(now - dayMs), endsAt: new Date(now + dayMs), isActive: false },
            ],
          });

          const found = await repository.findPublicById(id, tx);

          expect(found).not.toBeNull();
          expect(found?.branches.map((b) => b.branch.label)).toStrictEqual(["Active Branch"]);
          expect(found?.branches[0]?.operatingHours.map((h) => h.dayOfWeek)).toStrictEqual([0, 2]);
          expect(found?.cuisines).toStrictEqual(["Grills", "Mezze"]);
          expect(found?.activePromotions.map((p) => p.title)).toStrictEqual(["Active Promo"]);
        });
      });

      it("returns null for unknown, non-approved, suspended, deleted, or zero-active-branch restaurants", async () => {
        await withRollback(async (tx) => {
          const cityId = await createCity(tx);
          const pending = await createPublicRestaurant(tx, {
            name: `P ${randomUUID()}`,
            status: "pending",
            branches: [{ cityId, label: "Main" }],
          });
          const rejected = await createPublicRestaurant(tx, {
            name: `R ${randomUUID()}`,
            status: "rejected",
            branches: [{ cityId, label: "Main" }],
          });
          const suspended = await createPublicRestaurant(tx, {
            name: `S ${randomUUID()}`,
            accountStatus: "suspended",
            branches: [{ cityId, label: "Main" }],
          });
          const deleted = await createPublicRestaurant(tx, {
            name: `D ${randomUUID()}`,
            deleted: true,
            branches: [{ cityId, label: "Main" }],
          });
          const noActiveBranch = await createPublicRestaurant(tx, {
            name: `N ${randomUUID()}`,
            branches: [{ cityId, label: "Main", isActive: false }],
          });

          expect(await repository.findPublicById(randomUUID(), tx)).toBeNull();
          expect(await repository.findPublicById(pending, tx)).toBeNull();
          expect(await repository.findPublicById(rejected, tx)).toBeNull();
          expect(await repository.findPublicById(suspended, tx)).toBeNull();
          expect(await repository.findPublicById(deleted, tx)).toBeNull();
          expect(await repository.findPublicById(noActiveBranch, tx)).toBeNull();
        });
      });
    });
});
