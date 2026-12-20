import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { MenuItemsRepository } from "../menu-items.repository.js";
import type { MenuOptionsRepository } from "../menu-options.repository.js";
import { MenuOptionsService } from "../menu-options.service.js";
import {
  MenuItemNotFoundError,
  OptionGroupNotFoundError,
  OptionInUseError,
  OptionSelectionRangeError,
  OptionValueNameInUseError,
  OptionValueNotFoundError,
} from "../menu.errors.js";
import type {
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  NewOptionGroup,
  NewOptionValue,
  OptionGroupChanges,
  OptionValueChanges,
} from "../menu.types.js";

const group = { id: "g-1", menuItemId: "item-1", name: "Size", minSelection: 1, maxSelection: 1, isRequired: true } as unknown as MenuItemOptionGroupRow;
const value = (id: string, groupId = "g-1") =>
  ({ id, optionGroupId: groupId, name: `Option ${id}`, priceAdjustment: "0.00", displayOrder: 0 }) as unknown as MenuItemOptionValueRow;

const setup = () => {
  const tx = { label: "tx" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };
  const options = {
    isItemOwned: vi.fn(async (_restaurantId: string, _itemId: string): Promise<boolean> => true),
    isGroupOfItem: vi.fn(async (_itemId: string, _groupId: string): Promise<boolean> => true),
    createGroup: vi.fn(async (_itemId: string, _data: NewOptionGroup, _client?: DbClient): Promise<MenuItemOptionGroupRow> => group),
    createValues: vi.fn(
      async (_groupId: string, values: readonly NewOptionValue[], _client?: DbClient): Promise<MenuItemOptionValueRow[]> =>
        values.map((_v, index) => value(`v-${index}`)),
    ),
    updateGroup: vi.fn(async (_itemId: string, _groupId: string, _changes: OptionGroupChanges): Promise<MenuItemOptionGroupRow | null> => group),
    updateValue: vi.fn(
      async (_groupId: string, valueId: string, _changes: OptionValueChanges): Promise<MenuItemOptionValueRow | null> => value(valueId),
    ),
    deleteGroupWithValues: vi.fn(async (_itemId: string, _groupId: string, _client?: DbClient): Promise<number> => 1),
    deleteValue: vi.fn(async (_groupId: string, _valueId: string): Promise<number> => 1),
  };
  const items = {
    findOptionGroups: vi.fn(async (_itemId: string): Promise<MenuItemOptionGroupRow[]> => [group]),
    findOptionValues: vi.fn(
      async (_groupIds: readonly string[], _client?: DbClient): Promise<MenuItemOptionValueRow[]> => [value("v-1"), value("v-x", "g-2")],
    ),
  };
  const restaurantsService = { requireIdByUserId: vi.fn(async (_userId: string): Promise<string> => "restaurant-1") };
  const service = new MenuOptionsService(
    db as unknown as TransactionRunner,
    options as unknown as MenuOptionsRepository,
    items as unknown as MenuItemsRepository,
    restaurantsService,
  );
  return { service, tx, db, options, items, restaurantsService };
};

describe("MenuOptionsService", () => {
  describe("the chain", () => {
    it("checks the item through the caller's restaurant, then the group through the item", async () => {
      const { service, options } = setup();

      await service.deleteValue("user-1", "item-1", "g-1", "v-1");

      expect(options.isItemOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1");
      expect(options.isGroupOfItem).toHaveBeenCalledExactlyOnceWith("item-1", "g-1");
      expect(options.deleteValue).toHaveBeenCalledExactlyOnceWith("g-1", "v-1");
    });

    it("throws MenuItemNotFoundError when the item isn't the caller's, and never checks the group or writes", async () => {
      const { service, options } = setup();
      options.isItemOwned.mockResolvedValueOnce(false);

      await expect(service.updateValue("user-1", "item-9", "g-1", "v-1", { name: "XL" })).rejects.toThrow(MenuItemNotFoundError);

      expect(options.isGroupOfItem).not.toHaveBeenCalled();
      expect(options.updateValue).not.toHaveBeenCalled();
    });

    it("throws OptionGroupNotFoundError when the group isn't the item's, and never writes", async () => {
      const { service, options } = setup();
      options.isGroupOfItem.mockResolvedValueOnce(false);

      await expect(service.createValue("user-1", "item-1", "g-9", { name: "XL" })).rejects.toThrow(OptionGroupNotFoundError);

      expect(options.createValues).not.toHaveBeenCalled();
    });

    it("checks only the item on the group-list route", async () => {
      const { service, options } = setup();

      await service.listGroups("user-1", "item-1");

      expect(options.isGroupOfItem).not.toHaveBeenCalled();
    });

    it("lets the restaurant's 404 through and checks nothing else", async () => {
      const { service, options, restaurantsService } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(new MenuItemNotFoundError());

      await expect(service.listGroups("user-1", "item-1")).rejects.toThrow(MenuItemNotFoundError);

      expect(options.isItemOwned).not.toHaveBeenCalled();
    });
  });

  describe("listGroups", () => {
    it("reads the values of the item's groups and nests each under its own group", async () => {
      const { service, items } = setup();

      const result = await service.listGroups("user-1", "item-1");

      expect(items.findOptionValues).toHaveBeenCalledExactlyOnceWith(["g-1"]);
      expect(result).toMatchObject([{ id: "g-1", values: [{ id: "v-1" }] }]);
    });
  });

  describe("createGroup", () => {
    it("creates the group and its values with the same transaction, and reads them back in list order", async () => {
      const { service, tx, options, items } = setup();

      const result = await service.createGroup("user-1", "item-1", { name: "Size", values: [{ name: "S" }, { name: "L" }] });

      expect(options.createGroup).toHaveBeenCalledExactlyOnceWith("item-1", { name: "Size" }, tx);
      expect(options.createValues).toHaveBeenCalledExactlyOnceWith("g-1", [{ name: "S" }, { name: "L" }], tx);
      expect(items.findOptionValues).toHaveBeenCalledExactlyOnceWith(["g-1"], tx);
      expect(result.values.map((v) => v.id)).toEqual(["v-1"]);
    });

    it("lets a value conflict through, so the transaction rolls back", async () => {
      const { service, options } = setup();
      options.createValues.mockRejectedValueOnce(new OptionValueNameInUseError());

      await expect(service.createGroup("user-1", "item-1", { name: "Size", values: [{ name: "S" }] })).rejects.toThrow(
        OptionValueNameInUseError,
      );
    });
  });

  describe("updateGroup", () => {
    it("passes only the sent fields and answers the group with its values", async () => {
      const { service, options, items } = setup();

      const result = await service.updateGroup("user-1", "item-1", "g-1", { maxSelection: 2, name: undefined });

      expect(options.updateGroup.mock.calls[0]).toStrictEqual(["item-1", "g-1", { maxSelection: 2 }]);
      expect(items.findOptionValues).toHaveBeenCalledExactlyOnceWith(["g-1"]);
      expect(result.values.map((v) => v.id)).toEqual(["v-1"]);
    });

    it("lets the CHECK's 400 through", async () => {
      const { service, options } = setup();
      options.updateGroup.mockRejectedValueOnce(new OptionSelectionRangeError());

      await expect(service.updateGroup("user-1", "item-1", "g-1", { minSelection: 3 })).rejects.toThrow(OptionSelectionRangeError);
    });

    it("throws OptionGroupNotFoundError when nothing was updated", async () => {
      const { service, options } = setup();
      options.updateGroup.mockResolvedValueOnce(null);

      await expect(service.updateGroup("user-1", "item-1", "g-1", { name: "Sizes" })).rejects.toThrow(OptionGroupNotFoundError);
    });
  });

  describe("deleteGroup", () => {
    it("deletes the group with its values in a transaction", async () => {
      const { service, tx, options } = setup();

      await service.deleteGroup("user-1", "item-1", "g-1");

      expect(options.deleteGroupWithValues).toHaveBeenCalledExactlyOnceWith("item-1", "g-1", tx);
    });

    it("throws OptionGroupNotFoundError when nothing was deleted", async () => {
      const { service, options } = setup();
      options.deleteGroupWithValues.mockResolvedValueOnce(0);

      await expect(service.deleteGroup("user-1", "item-1", "g-1")).rejects.toThrow(OptionGroupNotFoundError);
    });

    it("lets OptionInUseError through", async () => {
      const { service, options } = setup();
      options.deleteGroupWithValues.mockRejectedValueOnce(new OptionInUseError());

      await expect(service.deleteGroup("user-1", "item-1", "g-1")).rejects.toThrow(OptionInUseError);
    });
  });

  describe("values", () => {
    it("updateValue passes only the sent fields and filters by the group", async () => {
      const { service, options } = setup();

      await service.updateValue("user-1", "item-1", "g-1", "v-1", { priceAdjustment: -2.5, name: undefined });

      expect(options.updateValue.mock.calls[0]).toStrictEqual(["g-1", "v-1", { priceAdjustment: -2.5 }]);
    });

    it("updateValue throws OptionValueNotFoundError for a value of another group", async () => {
      const { service, options } = setup();
      options.updateValue.mockResolvedValueOnce(null);

      await expect(service.updateValue("user-1", "item-1", "g-1", "v-9", { name: "XL" })).rejects.toThrow(OptionValueNotFoundError);
    });

    it("deleteValue throws OptionValueNotFoundError when nothing was deleted", async () => {
      const { service, options } = setup();
      options.deleteValue.mockResolvedValueOnce(0);

      await expect(service.deleteValue("user-1", "item-1", "g-1", "v-9")).rejects.toThrow(OptionValueNotFoundError);
    });

    it("createValue answers the created value", async () => {
      const { service, options } = setup();

      const result = await service.createValue("user-1", "item-1", "g-1", { name: "XL", priceAdjustment: 35 });

      expect(options.createValues).toHaveBeenCalledExactlyOnceWith("g-1", [{ name: "XL", priceAdjustment: 35 }]);
      expect(result.id).toBe("v-0");
    });
  });
});
