import { randomUUID } from "node:crypto";
import type { Db, DbClient } from "../../prisma/db.js";
import {
  OptionGroupNameInUseError,
  OptionInUseError,
  OptionRequiredNeedsMinError,
  OptionSelectionRangeError,
  OptionValueNameInUseError,
} from "./menu.errors.js";
import type {
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  NewOptionGroup,
  NewOptionValue,
  OptionGroupChanges,
  OptionValueChanges,
} from "./menu.types.js";

const GROUP_NAME_KEY = "menu_item_option_groups_menu_item_id_name_key";
const VALUE_NAME_KEY = "menu_item_option_values_option_group_id_name_key";
// Prisma 8 names a @@check constraint by its name: plus a hash, e.g. ..._selection_range_valid_645f1a7a.
const SELECTION_RANGE_CHECK = "menu_item_option_groups_selection_range_valid";
const REQUIRED_MIN_CHECK = "menu_item_option_groups_required_implies_min";
const IN_USE_FKS: ReadonlySet<string> = new Set([
  "shopping_cart_item_options_option_group_id_fkey",
  "shopping_cart_item_options_option_value_id_fkey",
  "order_item_options_option_group_id_fkey",
  "order_item_options_option_value_id_fkey",
]);

const violation = (error: unknown): { sqlState?: unknown; constraint?: unknown } =>
  typeof error === "object" && error !== null ? (error as { sqlState?: unknown; constraint?: unknown }) : {};

const is = (error: unknown, sqlState: string, matches: (constraint: string) => boolean): boolean => {
  const found = violation(error);
  return found.sqlState === sqlState && typeof found.constraint === "string" && matches(found.constraint);
};

const translateGroupWrite = (error: unknown): unknown => {
  if (is(error, "23505", (c) => c === GROUP_NAME_KEY)) return new OptionGroupNameInUseError();
  if (is(error, "23514", (c) => c.startsWith(SELECTION_RANGE_CHECK))) return new OptionSelectionRangeError();
  if (is(error, "23514", (c) => c.startsWith(REQUIRED_MIN_CHECK))) return new OptionRequiredNeedsMinError();
  return error;
};

const translateValueWrite = (error: unknown): unknown =>
  is(error, "23505", (c) => c === VALUE_NAME_KEY) ? new OptionValueNameInUseError() : error;

// 23001 restrict_violation: carts and orders reference groups and values with ON DELETE RESTRICT.
const translateDelete = (error: unknown): unknown =>
  is(error, "23001", (c) => IN_USE_FKS.has(c)) ? new OptionInUseError() : error;

const toMoney = (value: number): MenuItemOptionValueRow["priceAdjustment"] =>
  value.toFixed(2) as MenuItemOptionValueRow["priceAdjustment"];

const toValueColumns = ({ priceAdjustment, ...fields }: OptionValueChanges) => ({
  ...fields,
  ...(priceAdjustment === undefined ? {} : { priceAdjustment: toMoney(priceAdjustment) }),
});

export class MenuOptionsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async isItemOwned(restaurantId: string, itemId: string, client: DbClient = this.db): Promise<boolean> {
    const item = await client.orm.public.MenuItem.where({ id: itemId, restaurantId }).select("id").first();
    return item !== null;
  }

  async isGroupOfItem(itemId: string, groupId: string, client: DbClient = this.db): Promise<boolean> {
    const group = await client.orm.public.MenuItemOptionGroup.where({ id: groupId, menuItemId: itemId }).select("id").first();
    return group !== null;
  }

  async createGroup(itemId: string, data: NewOptionGroup, client: DbClient = this.db): Promise<MenuItemOptionGroupRow> {
    try {
      // menu_item_option_groups.id has no database default.
      return await client.orm.public.MenuItemOptionGroup.create({
        id: randomUUID(),
        menuItemId: itemId,
        name: data.name,
        minSelection: data.minSelection ?? 0,
        maxSelection: data.maxSelection ?? 1,
        isRequired: data.isRequired ?? false,
      });
    } catch (error) {
      throw translateGroupWrite(error);
    }
  }

  async createValues(
    groupId: string,
    values: readonly NewOptionValue[],
    client: DbClient = this.db,
  ): Promise<MenuItemOptionValueRow[]> {
    if (values.length === 0) return [];
    try {
      // menu_item_option_values.id has no database default.
      return await client.orm.public.MenuItemOptionValue.createAll(
        values.map((value) => ({
          id: randomUUID(),
          optionGroupId: groupId,
          name: value.name,
          priceAdjustment: toMoney(value.priceAdjustment ?? 0),
          displayOrder: value.displayOrder === undefined ? 0 : value.displayOrder,
        })),
      );
    } catch (error) {
      throw translateValueWrite(error);
    }
  }

  async updateGroup(
    itemId: string,
    groupId: string,
    changes: OptionGroupChanges,
    client: DbClient = this.db,
  ): Promise<MenuItemOptionGroupRow | null> {
    try {
      return await client.orm.public.MenuItemOptionGroup.where({ id: groupId, menuItemId: itemId }).update(changes);
    } catch (error) {
      throw translateGroupWrite(error);
    }
  }

  async updateValue(
    groupId: string,
    valueId: string,
    changes: OptionValueChanges,
    client: DbClient = this.db,
  ): Promise<MenuItemOptionValueRow | null> {
    try {
      return await client.orm.public.MenuItemOptionValue.where({ id: valueId, optionGroupId: groupId }).update(
        toValueColumns(changes),
      );
    } catch (error) {
      throw translateValueWrite(error);
    }
  }

  // Values first: they reference the group with RESTRICT.
  async deleteGroupWithValues(itemId: string, groupId: string, client: DbClient = this.db): Promise<number> {
    try {
      await client.orm.public.MenuItemOptionValue.where({ optionGroupId: groupId }).deleteAndCount();
      return await client.orm.public.MenuItemOptionGroup.where({ id: groupId, menuItemId: itemId }).deleteAndCount();
    } catch (error) {
      throw translateDelete(error);
    }
  }

  async deleteValue(groupId: string, valueId: string, client: DbClient = this.db): Promise<number> {
    try {
      return await client.orm.public.MenuItemOptionValue.where({ id: valueId, optionGroupId: groupId }).deleteAndCount();
    } catch (error) {
      throw translateDelete(error);
    }
  }
}
