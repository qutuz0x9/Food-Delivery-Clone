import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuItemCategoryNotAvailableError, MenuItemNameInUseError } from "../menu.errors.js";
import type { NewMenuItem } from "../menu.types.js";

const repository = new MenuItemsRepository(db);
const FIRST_PAGE = { page: 1, limit: 20 };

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

const createCategory = async (restaurantId: string, tx: Tx, name = `Section ${randomUUID()}`): Promise<string> => {
  const id = randomUUID();
  await tx.orm.public.MenuCategory.create({ id, restaurantId, name: name as Varchar<100> });
  return id;
};

const newItem = (categoryId: string, overrides: Partial<NewMenuItem> = {}): NewMenuItem => ({
  categoryId,
  name: `Item ${randomUUID()}`,
  basePrice: 150,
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

describe("MenuItemsRepository (database)", () => {
  describe("create", () => {
    it("stores the price as exact text with 2 decimals, and the defaults", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);

        const item = await repository.create(restaurantId, newItem(categoryId, { basePrice: 19.99 }), tx);

        expect(item).toMatchObject({ basePrice: "19.99", description: null, preparationTime: null, isAvailable: true, isActive: true });
      });
    });

    it("throws MenuItemCategoryNotAvailableError when the section is another restaurant's (composite FK)", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const othersCategory = await createCategory(other, tx);

        const error = await rejectionOf(repository.create(restaurantId, newItem(othersCategory), tx));

        expect(error).toBeInstanceOf(MenuItemCategoryNotAvailableError);
      });
    });

    it("lets a new active item take the name of an inactive one", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        await repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill", isActive: false }), tx);

        const item = await repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill" }), tx);

        expect(item.isActive).toBe(true);
      });
    });

    it("throws MenuItemNameInUseError for a name an active item already uses", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        await repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill" }), tx);

        const error = await rejectionOf(repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill" }), tx));

        expect(error).toBeInstanceOf(MenuItemNameInUseError);
      });
    });
  });

  describe("findPageOwned", () => {
    it("filters by section, availability, active and a search with % in it, counts all matches and orders by name", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const mains = await createCategory(restaurantId, tx);
        const drinks = await createCategory(restaurantId, tx);
        await repository.create(restaurantId, newItem(mains, { name: "Zesty 100% Grill" }), tx);
        await repository.create(restaurantId, newItem(mains, { name: "Apple 100% Grill" }), tx);
        await repository.create(restaurantId, newItem(mains, { name: "Sold out 100% Grill", isAvailable: false }), tx);
        await repository.create(restaurantId, newItem(mains, { name: "Hidden 100% Grill", isActive: false }), tx);
        await repository.create(restaurantId, newItem(drinks, { name: "100% Grill juice" }), tx);
        await repository.create(restaurantId, newItem(mains, { name: "1000 Grill" }), tx);
        await repository.create(other, newItem(await createCategory(other, tx), { name: "Other 100% Grill" }), tx);

        const page = await repository.findPageOwned(
          restaurantId,
          { categoryId: mains, search: "100% grill", isAvailable: true, isActive: true },
          FIRST_PAGE,
          tx,
        );

        expect(page.rows.map((row) => row.name)).toEqual(["Apple 100% Grill", "Zesty 100% Grill"]);
        expect(page.totalItems).toBe(2);
        expect(page.rows[0]?.category?.name).toBeDefined();
      });
    });

    it("returns one page but counts every match", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        for (const name of ["A", "B", "C"]) await repository.create(restaurantId, newItem(categoryId, { name }), tx);

        const page = await repository.findPageOwned(restaurantId, {}, { page: 2, limit: 2 }, tx);

        expect(page.rows.map((row) => row.name)).toEqual(["C"]);
        expect(page.totalItems).toBe(3);
      });
    });
  });

  describe("findImages", () => {
    it("returns the images of the given items by display order", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        const item = await repository.create(restaurantId, newItem(categoryId), tx);
        const otherItem = await repository.create(restaurantId, newItem(categoryId), tx);
        await tx.orm.public.MenuItemImage.create({ id: randomUUID(), menuItemId: item.id, imageUrl: "https://cdn.example.com/2.jpg", displayOrder: 2 });
        await tx.orm.public.MenuItemImage.create({ id: randomUUID(), menuItemId: item.id, imageUrl: "https://cdn.example.com/1.jpg", displayOrder: 1 });
        await tx.orm.public.MenuItemImage.create({ id: randomUUID(), menuItemId: otherItem.id, imageUrl: "https://cdn.example.com/x.jpg", displayOrder: 0 });

        const images = await repository.findImages([item.id], tx);

        expect(images.map((image) => image.imageUrl)).toEqual(["https://cdn.example.com/1.jpg", "https://cdn.example.com/2.jpg"]);
      });
    });
  });

  describe("createImage and deleteImage", () => {
    it("saves the image on the item and deletes it only through its own item, answering its key", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        const item = await repository.create(restaurantId, newItem(categoryId), tx);
        const otherItem = await repository.create(restaurantId, newItem(categoryId), tx);
        const image = await repository.createImage(item.id, "menu-items/a.png", 4, tx);
        const sibling = await repository.createImage(item.id, "menu-items/b.png", 5, tx);

        const throughOther = await repository.deleteImage(otherItem.id, image.id, tx);
        const deleted = await repository.deleteImage(item.id, image.id, tx);
        const again = await repository.deleteImage(item.id, image.id, tx);

        expect(image).toMatchObject({ menuItemId: item.id, imageUrl: "menu-items/a.png", displayOrder: 4 });
        expect([throughOther, deleted, again]).toStrictEqual([null, "menu-items/a.png", null]);
        expect((await repository.findImages([item.id], tx)).map(({ id }) => id)).toStrictEqual([sibling.id]);
      });
    });
  });

  describe("lockOwned", () => {
    it("is true for the restaurant's own item and false for another restaurant's", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const item = await repository.create(restaurantId, newItem(await createCategory(restaurantId, tx)), tx);

        expect(await repository.lockOwned(restaurantId, item.id, tx)).toBe(true);
        expect(await repository.lockOwned(other, item.id, tx)).toBe(false);
      });
    });
  });

  describe("updateOwned", () => {
    it("changes only the sent fields, stores the price as text and moves updatedAt", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        const item = await repository.create(restaurantId, newItem(categoryId, { preparationTime: 25 }), tx);
        await tx.orm.public.MenuItem.where({ id: item.id }).update({ updatedAt: "2026-01-01 00:00:00" as never });

        const updated = await repository.updateOwned(restaurantId, item.id, { basePrice: 9.5 }, tx);

        expect(updated).toMatchObject({ basePrice: "9.50", preparationTime: 25, name: item.name });
        expect(updated?.updatedAt).not.toBe("2026-01-01 00:00:00");
      });
    });

    it("returns null for another restaurant's item and changes nothing", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const item = await repository.create(owner, newItem(await createCategory(owner, tx)), tx);

        const updated = await repository.updateOwned(other, item.id, { isAvailable: false, basePrice: 1 }, tx);

        expect(updated).toBeNull();
        expect(await repository.findOwned(owner, item.id, tx)).toMatchObject({ isAvailable: true, basePrice: "150.00" });
      });
    });

    it("throws MenuItemNameInUseError when reactivating onto a name an active item took meanwhile", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const categoryId = await createCategory(restaurantId, tx);
        const old = await repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill", isActive: false }), tx);
        await repository.create(restaurantId, newItem(categoryId, { name: "Mixed Grill" }), tx);

        const error = await rejectionOf(repository.updateOwned(restaurantId, old.id, { isActive: true }, tx));

        expect(error).toBeInstanceOf(MenuItemNameInUseError);
      });
    });
  });

  describe("findOwned", () => {
    it("returns the item with its section's name, and null for another restaurant", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const categoryId = await createCategory(owner, tx, "Mains");
        const item = await repository.create(owner, newItem(categoryId), tx);

        const own = await repository.findOwned(owner, item.id, tx);
        const foreign = await repository.findOwned(other, item.id, tx);

        expect(own?.category?.name).toBe("Mains");
        expect(foreign).toBeNull();
      });
    });
  });
});
