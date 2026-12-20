import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { MenuCategoriesRepository } from "../menu-categories.repository.js";
import { MenuCategoryHasItemsError, MenuCategoryNameInUseError } from "../menu.errors.js";

const repository = new MenuCategoriesRepository(db);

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
  await tx.orm.public.Restaurant.create({ id: restaurantId, userId, name: `Restaurant ${restaurantId}` as Varchar<150> });
  return restaurantId;
};

const createItem = async (restaurantId: string, categoryId: string, tx: Tx, isActive = true): Promise<void> => {
  await tx.orm.public.MenuItem.create({
    id: randomUUID(),
    restaurantId,
    categoryId,
    name: `Item ${randomUUID()}` as Varchar<150>,
    basePrice: "50.00" as never,
    isActive,
  });
};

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

describe("MenuCategoriesRepository (database)", () => {
  describe("create", () => {
    it("saves the section active by default, with no display order", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);

        const category = await repository.create(restaurantId, { name: "Starters" }, tx);

        expect(category).toMatchObject({ restaurantId, name: "Starters", displayOrder: null, isActive: true });
      });
    });

    it("lets another restaurant use the same name", async () => {
      await withRollback(async (tx) => {
        const first = await createRestaurant(tx);
        const second = await createRestaurant(tx);
        await repository.create(first, { name: "Starters" }, tx);

        const category = await repository.create(second, { name: "Starters" }, tx);

        expect(category.name).toBe("Starters");
      });
    });

    it("lets a new active section take the name of an inactive one", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        await repository.create(restaurantId, { name: "Starters", isActive: false }, tx);

        const category = await repository.create(restaurantId, { name: "Starters" }, tx);

        expect(category.isActive).toBe(true);
      });
    });

    it("throws MenuCategoryNameInUseError for a name an active section already uses", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        await repository.create(restaurantId, { name: "Starters" }, tx);

        const error = await rejectionOf(repository.create(restaurantId, { name: "Starters" }, tx));

        expect(error).toBeInstanceOf(MenuCategoryNameInUseError);
      });
    });
  });

  describe("findAllOwned", () => {
    it("returns only the restaurant's sections, inactive ones included, by display order with no order last", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const unordered = await repository.create(restaurantId, { name: "Extras" }, tx);
        const second = await repository.create(restaurantId, { name: "Mains", displayOrder: 2, isActive: false }, tx);
        const first = await repository.create(restaurantId, { name: "Starters", displayOrder: 1 }, tx);
        await repository.create(other, { name: "Pizza", displayOrder: 0 }, tx);

        const categories = await repository.findAllOwned(restaurantId, tx);

        expect(categories.map((category) => category.id)).toEqual([first.id, second.id, unordered.id]);
      });
    });
  });

  describe("findOwned", () => {
    it("returns null for another restaurant's section", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const category = await repository.create(owner, { name: "Starters" }, tx);

        const found = await repository.findOwned(other, category.id, tx);

        expect(found).toBeNull();
      });
    });
  });

  describe("updateOwned", () => {
    it("changes only the sent fields", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const category = await repository.create(restaurantId, { name: "Starters", displayOrder: 1 }, tx);

        const updated = await repository.updateOwned(restaurantId, category.id, { displayOrder: null }, tx);

        expect(updated).toMatchObject({ id: category.id, name: "Starters", displayOrder: null, isActive: true });
      });
    });

    it("returns null for another restaurant's section and changes nothing", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const category = await repository.create(owner, { name: "Starters" }, tx);

        const updated = await repository.updateOwned(other, category.id, { name: "Hijacked", isActive: false }, tx);

        expect(updated).toBeNull();
        expect(await repository.findOwned(owner, category.id, tx)).toMatchObject({ name: "Starters", isActive: true });
      });
    });

    it("throws MenuCategoryNameInUseError when renaming to an active section's name", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        await repository.create(restaurantId, { name: "Starters" }, tx);
        const mains = await repository.create(restaurantId, { name: "Mains" }, tx);

        const error = await rejectionOf(repository.updateOwned(restaurantId, mains.id, { name: "Starters" }, tx));

        expect(error).toBeInstanceOf(MenuCategoryNameInUseError);
      });
    });

    it("throws MenuCategoryNameInUseError when reactivating onto a name an active section took meanwhile", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const old = await repository.create(restaurantId, { name: "Starters", isActive: false }, tx);
        await repository.create(restaurantId, { name: "Starters" }, tx);

        const error = await rejectionOf(repository.updateOwned(restaurantId, old.id, { isActive: true }, tx));

        expect(error).toBeInstanceOf(MenuCategoryNameInUseError);
      });
    });
  });

  describe("deleteOwned", () => {
    it("deletes a section with no items", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const category = await repository.create(restaurantId, { name: "Starters" }, tx);

        const count = await repository.deleteOwned(restaurantId, category.id, tx);

        expect(count).toBe(1);
        expect(await repository.findOwned(restaurantId, category.id, tx)).toBeNull();
      });
    });

    it("answers 0 for another restaurant's section, even one with items, and keeps it", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const category = await repository.create(owner, { name: "Starters" }, tx);
        await createItem(owner, category.id, tx);

        const count = await repository.deleteOwned(other, category.id, tx);

        expect(count).toBe(0);
        expect(await repository.findOwned(owner, category.id, tx)).not.toBeNull();
      });
    });

    it("throws MenuCategoryHasItemsError while an inactive item still points at the section", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const category = await repository.create(restaurantId, { name: "Starters" }, tx);
        await createItem(restaurantId, category.id, tx, false);

        const error = await rejectionOf(repository.deleteOwned(restaurantId, category.id, tx));

        expect(error).toBeInstanceOf(MenuCategoryHasItemsError);
      });
    });
  });
});
