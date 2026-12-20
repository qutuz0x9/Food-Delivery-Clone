import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { MenuOptionsRepository } from "../menu-options.repository.js";
import {
  OptionGroupNameInUseError,
  OptionRequiredNeedsMinError,
  OptionSelectionRangeError,
  OptionValueNameInUseError,
} from "../menu.errors.js";

const repository = new MenuOptionsRepository(db);

const createItem = async (tx: Tx): Promise<{ restaurantId: string; itemId: string }> => {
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
  const categoryId = randomUUID();
  await tx.orm.public.MenuCategory.create({ id: categoryId, restaurantId, name: "Mains" as Varchar<100> });
  const itemId = randomUUID();
  await tx.orm.public.MenuItem.create({
    id: itemId,
    restaurantId,
    categoryId,
    name: `Item ${itemId}` as Varchar<150>,
    basePrice: "50.00" as never,
  });
  return { restaurantId, itemId };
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

describe("MenuOptionsRepository (database)", () => {
  describe("the chain reads", () => {
    it("isItemOwned is true for the restaurant's own item and false for another restaurant", async () => {
      await withRollback(async (tx) => {
        const own = await createItem(tx);
        const other = await createItem(tx);

        const mine = await repository.isItemOwned(own.restaurantId, own.itemId, tx);
        const foreign = await repository.isItemOwned(other.restaurantId, own.itemId, tx);

        expect(mine).toBe(true);
        expect(foreign).toBe(false);
      });
    });

    it("isGroupOfItem is true for the item's own group and false through another item", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const other = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Size" }, tx);

        const own = await repository.isGroupOfItem(itemId, group.id, tx);
        const foreign = await repository.isGroupOfItem(other.itemId, group.id, tx);

        expect(own).toBe(true);
        expect(foreign).toBe(false);
      });
    });
  });

  describe("createGroup and createValues", () => {
    it("saves the group with the contract's defaults and values with money as text", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);

        const group = await repository.createGroup(itemId, { name: "Size" }, tx);
        const values = await repository.createValues(
          group.id,
          [{ name: "Regular" }, { name: "Small", priceAdjustment: -5 }, { name: "Large", priceAdjustment: 19.99 }],
          tx,
        );

        expect(group).toMatchObject({ minSelection: 0, maxSelection: 1, isRequired: false });
        expect(values.map((value) => [value.name, value.priceAdjustment, value.displayOrder])).toEqual([
          ["Regular", "0.00", 0],
          ["Small", "-5.00", 0],
          ["Large", "19.99", 0],
        ]);
      });
    });

    it("throws OptionGroupNameInUseError for a name the item already uses", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        await repository.createGroup(itemId, { name: "Size" }, tx);

        const error = await rejectionOf(repository.createGroup(itemId, { name: "Size" }, tx));

        expect(error).toBeInstanceOf(OptionGroupNameInUseError);
      });
    });

    it("lets another item use the same group name", async () => {
      await withRollback(async (tx) => {
        const first = await createItem(tx);
        const second = await createItem(tx);
        await repository.createGroup(first.itemId, { name: "Size" }, tx);

        const group = await repository.createGroup(second.itemId, { name: "Size" }, tx);

        expect(group.name).toBe("Size");
      });
    });

    it("throws OptionValueNameInUseError for a name the group already uses", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Size" }, tx);
        await repository.createValues(group.id, [{ name: "Large" }], tx);

        const error = await rejectionOf(repository.createValues(group.id, [{ name: "Large" }], tx));

        expect(error).toBeInstanceOf(OptionValueNameInUseError);
      });
    });
  });

  describe("updateGroup", () => {
    it("changes only the sent fields", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Extras", minSelection: 0, maxSelection: 3 }, tx);

        const updated = await repository.updateGroup(itemId, group.id, { maxSelection: 2 }, tx);

        expect(updated).toMatchObject({ name: "Extras", minSelection: 0, maxSelection: 2 });
      });
    });

    it("throws OptionSelectionRangeError when minSelection would pass the stored maxSelection", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Extras", maxSelection: 2 }, tx);

        const error = await rejectionOf(repository.updateGroup(itemId, group.id, { minSelection: 3 }, tx));

        expect(error).toBeInstanceOf(OptionSelectionRangeError);
      });
    });

    it("throws OptionRequiredNeedsMinError when a group with minSelection 0 is made required", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Extras" }, tx);

        const error = await rejectionOf(repository.updateGroup(itemId, group.id, { isRequired: true }, tx));

        expect(error).toBeInstanceOf(OptionRequiredNeedsMinError);
      });
    });

    it("returns null for a group of another item and changes nothing", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const other = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Size" }, tx);

        const updated = await repository.updateGroup(other.itemId, group.id, { name: "Hijacked" }, tx);

        expect(updated).toBeNull();
        expect((await tx.orm.public.MenuItemOptionGroup.where({ id: group.id }).first())?.name).toBe("Size");
      });
    });
  });

  describe("updateValue and deleteValue", () => {
    it("update stores a new price as text, and both miss a value of another group", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const size = await repository.createGroup(itemId, { name: "Size" }, tx);
        const extras = await repository.createGroup(itemId, { name: "Extras" }, tx);
        const [large] = await repository.createValues(size.id, [{ name: "Large" }], tx);

        const updated = await repository.updateValue(size.id, large?.id ?? "", { priceAdjustment: 2.5 }, tx);
        const wrongGroupUpdate = await repository.updateValue(extras.id, large?.id ?? "", { name: "Hijacked" }, tx);
        const wrongGroupDelete = await repository.deleteValue(extras.id, large?.id ?? "", tx);

        expect(updated?.priceAdjustment).toBe("2.50");
        expect(wrongGroupUpdate).toBeNull();
        expect(wrongGroupDelete).toBe(0);
      });
    });
  });

  describe("deleteGroupWithValues", () => {
    it("deletes the group and its values, and only for its own item", async () => {
      await withRollback(async (tx) => {
        const { itemId } = await createItem(tx);
        const other = await createItem(tx);
        const group = await repository.createGroup(itemId, { name: "Size" }, tx);
        await repository.createValues(group.id, [{ name: "S" }, { name: "L" }], tx);

        const throughOther = await repository.deleteGroupWithValues(other.itemId, group.id, tx);
        const deleted = await repository.deleteGroupWithValues(itemId, group.id, tx);

        expect(throughOther).toBe(0);
        expect(deleted).toBe(1);
        expect(await tx.orm.public.MenuItemOptionValue.where({ optionGroupId: group.id }).all()).toEqual([]);
      });
    });
  });
});
