import { randomUUID } from "node:crypto";
import type { Numeric, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { nowTimestamp } from "../../../common/timestamps.js";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { PublicMenuRepository } from "../public-menu.repository.js";

const repository = new PublicMenuRepository(db);
const FIRST_PAGE = { page: 1, limit: 20 };

const createCity = async (tx: Tx): Promise<string> => {
  const id = randomUUID();
  await tx.orm.public.City.create({
    id,
    name: `City ${id}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
    isActive: true,
  });
  return id;
};

interface RestaurantSeed {
  status?: "pending" | "approved" | "rejected";
  accountStatus?: "active" | "inactive" | "locked" | "suspended";
  deleted?: boolean;
  withActiveBranch?: boolean;
  withInactiveBranchOnly?: boolean;
  name?: string;
}

const createRestaurant = async (tx: Tx, cityId: string, seed: RestaurantSeed = {}): Promise<string> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `res-${userId}@example.com`,
    normalizedEmail: `res-${userId}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
    accountStatus: seed.accountStatus ?? "active",
    deletedAt: seed.deleted ? nowTimestamp() : null,
  });

  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: (seed.name ?? `Restaurant ${restaurantId}`) as Varchar<150>,
    status: seed.status ?? "approved",
  });

  const hasActiveBranch = seed.withActiveBranch ?? !seed.withInactiveBranchOnly;
  if (hasActiveBranch || seed.withInactiveBranchOnly) {
    await tx.orm.public.RestaurantBranch.create({
      id: randomUUID(),
      restaurantId,
      cityId,
      label: `Branch ${randomUUID()}` as Varchar<100>,
      street: "15 Ramses St",
      latitude: "30.056100" as Numeric<9, 6>,
      longitude: "31.239400" as Numeric<9, 6>,
      availabilityStatus: "open",
      isActive: !seed.withInactiveBranchOnly,
    });
  }

  return restaurantId;
};

const createCategory = async (
  tx: Tx,
  restaurantId: string,
  overrides: { name?: string; displayOrder?: number | null; isActive?: boolean } = {},
): Promise<string> => {
  const id = randomUUID();
  await tx.orm.public.MenuCategory.create({
    id,
    restaurantId,
    name: (overrides.name ?? `Category ${id}`) as Varchar<100>,
    displayOrder: overrides.displayOrder ?? null,
    isActive: overrides.isActive ?? true,
  });
  return id;
};

const createItem = async (
  tx: Tx,
  restaurantId: string,
  categoryId: string,
  overrides: {
    name?: string;
    description?: string | null;
    basePrice?: string;
    isAvailable?: boolean;
    isActive?: boolean;
  } = {},
): Promise<string> => {
  const id = randomUUID();
  await tx.orm.public.MenuItem.create({
    id,
    restaurantId,
    categoryId,
    name: (overrides.name ?? `Item ${id}`) as Varchar<150>,
    description: overrides.description ?? null,
    basePrice: (overrides.basePrice ?? "100.00") as Numeric<10, 2>,
    isAvailable: overrides.isAvailable ?? true,
    isActive: overrides.isActive ?? true,
  });
  return id;
};

afterAll(async () => {
  await db.close();
});

describe("PublicMenuRepository (database)", () => {
  describe("isRestaurantPublic", () => {
    it("returns true for an approved restaurant with an active user and an active branch", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const restaurantId = await createRestaurant(tx, cityId);

        const visible = await repository.isRestaurantPublic(restaurantId, tx);

        expect(visible).toBe(true);
      });
    });

    it.each<[string, RestaurantSeed]>([
      ["pending restaurant", { status: "pending" }],
      ["rejected restaurant", { status: "rejected" }],
      ["suspended user", { accountStatus: "suspended" }],
      ["soft-deleted user", { deleted: true }],
      ["restaurant with no branches", { withActiveBranch: false }],
      ["restaurant with only an inactive branch", { withInactiveBranchOnly: true }],
    ])("returns false for a %s", async (_label, seed) => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const restaurantId = await createRestaurant(tx, cityId, seed);

        const visible = await repository.isRestaurantPublic(restaurantId, tx);

        expect(visible).toBe(false);
      });
    });
  });

  describe("findActiveCategoriesByRestaurant and findActiveItemsByRestaurant", () => {
    it("returns only active categories ordered by displayOrder with nulls last, and only active items including sold-out ones", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const restaurantId = await createRestaurant(tx, cityId);
        const nullOrderCat = await createCategory(tx, restaurantId, { name: "Drinks", displayOrder: null });
        const secondCat = await createCategory(tx, restaurantId, { name: "Mains", displayOrder: 2 });
        const firstCat = await createCategory(tx, restaurantId, { name: "Starters", displayOrder: 1 });
        await createCategory(tx, restaurantId, { name: "Hidden", displayOrder: 0, isActive: false });

        const soldOutId = await createItem(tx, restaurantId, firstCat, { name: "Beta", isAvailable: false });
        const availableId = await createItem(tx, restaurantId, firstCat, { name: "Alpha", isAvailable: true });
        await createItem(tx, restaurantId, firstCat, { name: "Archived", isActive: false });

        const categories = await repository.findActiveCategoriesByRestaurant(restaurantId, tx);
        const items = await repository.findActiveItemsByRestaurant(restaurantId, tx);

        expect(categories.map((c) => c.id)).toStrictEqual([firstCat, secondCat, nullOrderCat]);
        expect(items.map((i) => i.id)).toStrictEqual([availableId, soldOutId]);
      });
    });
  });

  describe("searchPublicItems", () => {
    it("excludes hidden restaurants, inactive categories, inactive items, and unavailable items", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const token = `tok-${randomUUID().slice(0, 8)}`;

        const publicRes = await createRestaurant(tx, cityId, { name: "Visible Grill" });
        const activeCat = await createCategory(tx, publicRes, { name: "Grills" });
        const inactiveCat = await createCategory(tx, publicRes, { name: "Hidden Section", isActive: false });
        const visibleItemId = await createItem(tx, publicRes, activeCat, { name: `${token} Visible`, basePrice: "120.00" });
        await createItem(tx, publicRes, activeCat, { name: `${token} SoldOut`, isAvailable: false });
        await createItem(tx, publicRes, activeCat, { name: `${token} Inactive`, isActive: false });
        await createItem(tx, publicRes, inactiveCat, { name: `${token} InInactiveCat` });

        const pendingRes = await createRestaurant(tx, cityId, { status: "pending" });
        const pendingCat = await createCategory(tx, pendingRes);
        await createItem(tx, pendingRes, pendingCat, { name: `${token} PendingRes` });

        const suspendedRes = await createRestaurant(tx, cityId, { accountStatus: "suspended" });
        const suspendedCat = await createCategory(tx, suspendedRes);
        await createItem(tx, suspendedRes, suspendedCat, { name: `${token} SuspendedRes` });

        const deletedRes = await createRestaurant(tx, cityId, { deleted: true });
        const deletedCat = await createCategory(tx, deletedRes);
        await createItem(tx, deletedRes, deletedCat, { name: `${token} DeletedRes` });

        const noBranchRes = await createRestaurant(tx, cityId, { withActiveBranch: false });
        const noBranchCat = await createCategory(tx, noBranchRes);
        await createItem(tx, noBranchRes, noBranchCat, { name: `${token} NoBranchRes` });

        const result = await repository.searchPublicItems({ search: token }, FIRST_PAGE, tx);

        expect(result.totalItems).toBe(1);
        expect(result.rows.map((r) => r.id)).toStrictEqual([visibleItemId]);
        expect(result.rows[0]).toMatchObject({
          categoryName: "Grills",
          restaurantName: "Visible Grill",
        });
      });
    });

    it("matches search on name or description with escaped ILIKE wildcards, filters by restaurant, category, and price range, and paginates stably", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const tag = `t${randomUUID().slice(0, 6)}`;
        const resA = await createRestaurant(tx, cityId, { name: "Alpha Kitchen" });
        const resB = await createRestaurant(tx, cityId, { name: "Beta Kitchen" });
        const catA1 = await createCategory(tx, resA, { name: "Mains" });
        const catA2 = await createCategory(tx, resA, { name: "Sides" });
        const catB = await createCategory(tx, resB, { name: "Mains" });

        const item1 = await createItem(tx, resA, catA1, { name: `${tag} 100% Kofta`, basePrice: "150.00" });
        const item2 = await createItem(tx, resA, catA1, {
          name: `${tag} Platter`,
          description: "Includes 100% beef",
          basePrice: "200.00",
        });
        await createItem(tx, resA, catA1, { name: `${tag} 100% Cheap`, basePrice: "99.99" });
        await createItem(tx, resA, catA1, { name: `${tag} 100% Expensive`, basePrice: "200.01" });
        await createItem(tx, resA, catA1, { name: `${tag} 1000 Kofta`, basePrice: "150.00" });
        await createItem(tx, resA, catA2, { name: `${tag} 100% Fries`, basePrice: "50.00" });
        await createItem(tx, resB, catB, { name: `${tag} 100% Burger`, basePrice: "180.00" });

        const wildcardSearch = await repository.searchPublicItems(
          { search: "100%", restaurantId: resA, categoryId: catA1, minPrice: 100, maxPrice: 200 },
          { page: 1, limit: 1 },
          tx,
        );
        const page2 = await repository.searchPublicItems(
          { search: "100%", restaurantId: resA, categoryId: catA1, minPrice: 100, maxPrice: 200 },
          { page: 2, limit: 1 },
          tx,
        );

        expect(wildcardSearch.totalItems).toBe(2);
        expect(wildcardSearch.rows.map((r) => r.id)).toStrictEqual([item1]);
        expect(page2.totalItems).toBe(2);
        expect(page2.rows.map((r) => r.id)).toStrictEqual([item2]);
      });
    });
  });

  describe("findPublicItemById", () => {
    it("returns an active item of a visible restaurant even when sold out", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const restaurantId = await createRestaurant(tx, cityId, { name: "Nile Grill" });
        const categoryId = await createCategory(tx, restaurantId, { name: "Grills" });
        const itemId = await createItem(tx, restaurantId, categoryId, {
          name: "Sold Out Kofta",
          basePrice: "150.00",
          isAvailable: false,
        });

        const item = await repository.findPublicItemById(itemId, tx);

        expect(item).toMatchObject({
          id: itemId,
          name: "Sold Out Kofta",
          isAvailable: false,
          categoryId,
          categoryName: "Grills",
          restaurantId,
          restaurantName: "Nile Grill",
        });
      });
    });

    it("returns null for an inactive item, an item in an inactive category, or an item of a non-visible restaurant", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const publicRes = await createRestaurant(tx, cityId);
        const activeCat = await createCategory(tx, publicRes);
        const inactiveCat = await createCategory(tx, publicRes, { isActive: false });
        const inactiveItem = await createItem(tx, publicRes, activeCat, { isActive: false });
        const itemInInactiveCat = await createItem(tx, publicRes, inactiveCat);

        const pendingRes = await createRestaurant(tx, cityId, { status: "pending" });
        const pendingCat = await createCategory(tx, pendingRes);
        const pendingItem = await createItem(tx, pendingRes, pendingCat);

        const noBranchRes = await createRestaurant(tx, cityId, { withActiveBranch: false });
        const noBranchCat = await createCategory(tx, noBranchRes);
        const noBranchItem = await createItem(tx, noBranchRes, noBranchCat);

        const suspendedRes = await createRestaurant(tx, cityId, { accountStatus: "suspended" });
        const suspendedCat = await createCategory(tx, suspendedRes);
        const suspendedItem = await createItem(tx, suspendedRes, suspendedCat);

        const deletedRes = await createRestaurant(tx, cityId, { deleted: true });
        const deletedCat = await createCategory(tx, deletedRes);
        const deletedItem = await createItem(tx, deletedRes, deletedCat);

        expect(await repository.findPublicItemById(inactiveItem, tx)).toBeNull();
        expect(await repository.findPublicItemById(itemInInactiveCat, tx)).toBeNull();
        expect(await repository.findPublicItemById(pendingItem, tx)).toBeNull();
        expect(await repository.findPublicItemById(noBranchItem, tx)).toBeNull();
        expect(await repository.findPublicItemById(suspendedItem, tx)).toBeNull();
        expect(await repository.findPublicItemById(deletedItem, tx)).toBeNull();
      });
    });
  });

  describe("findOrderableItemIds", () => {
    it("returns only the asked items that a customer can order now", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx);
        const restaurantId = await createRestaurant(tx, cityId);
        const pendingId = await createRestaurant(tx, cityId, { status: "pending" });
        const categoryId = await createCategory(tx, restaurantId);
        const hiddenCategoryId = await createCategory(tx, restaurantId, { isActive: false });
        const pendingCategoryId = await createCategory(tx, pendingId);
        const orderable = await createItem(tx, restaurantId, categoryId);
        const notAsked = await createItem(tx, restaurantId, categoryId);
        const soldOut = await createItem(tx, restaurantId, categoryId, { isAvailable: false });
        const removed = await createItem(tx, restaurantId, categoryId, { isActive: false });
        const hiddenSection = await createItem(tx, restaurantId, hiddenCategoryId);
        const notApproved = await createItem(tx, pendingId, pendingCategoryId);

        const ids = await repository.findOrderableItemIds(
          [orderable, soldOut, removed, hiddenSection, notApproved],
          tx,
        );

        expect(ids).toStrictEqual([orderable]);
        expect(ids).not.toContain(notAsked);
      });
    });

    it("returns an empty list for no ids", async () => {
      await withRollback(async (tx) => {
        expect(await repository.findOrderableItemIds([], tx)).toStrictEqual([]);
      });
    });
  });
});
