import { randomUUID } from "node:crypto";
import { and } from "@prisma/orm-postgres/orm-client";
import { containsPattern } from "../../common/like-pattern.js";
import { offsetOf, type PageRequest } from "../../common/pagination.js";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import { MenuItemCategoryNotAvailableError, MenuItemInUseError, MenuItemNameInUseError } from "./menu.errors.js";
import type {
  MenuItemChanges,
  MenuItemFilters,
  MenuItemImageRow,
  MenuItemOptionGroupRow,
  MenuItemOptionValueRow,
  MenuItemRow,
  MenuItemWithCategoryRow,
  NewMenuItem,
} from "./menu.types.js";

const ACTIVE_NAME_INDEX = "menu_items_active_name_unique";
const CATEGORY_FK = "menu_items_category_id_restaurant_id_fkey";
const IN_USE_FKS: ReadonlySet<string> = new Set([
  "shopping_cart_items_menu_item_id_fkey",
  "shopping_cart_item_options_option_group_id_fkey",
  "shopping_cart_item_options_option_value_id_fkey",
  "order_items_menu_item_id_fkey",
  "order_item_options_option_group_id_fkey",
  "order_item_options_option_value_id_fkey",
]);

const violation = (error: unknown): { sqlState?: unknown; constraint?: unknown } =>
  typeof error === "object" && error !== null ? (error as { sqlState?: unknown; constraint?: unknown }) : {};

// Prisma 8 names a partial unique index by its name: plus a hash, e.g. ..._active_name_unique_a241d28a.
const isActiveNameTaken = (error: unknown): boolean => {
  const { sqlState, constraint } = violation(error);
  return sqlState === "23505" && typeof constraint === "string" && constraint.startsWith(ACTIVE_NAME_INDEX);
};

// The section was deleted between the service's check and this write.
const isCategoryGone = (error: unknown): boolean => {
  const { sqlState, constraint } = violation(error);
  return sqlState === "23503" && constraint === CATEGORY_FK;
};

// 23001 restrict_violation: every FK into the item and its options is ON DELETE RESTRICT.
const isInCartOrOrder = (error: unknown): boolean => {
  const { sqlState, constraint } = violation(error);
  return sqlState === "23001" && typeof constraint === "string" && IN_USE_FKS.has(constraint);
};

const translateWriteError = (error: unknown): unknown => {
  if (isActiveNameTaken(error)) return new MenuItemNameInUseError();
  if (isCategoryGone(error)) return new MenuItemCategoryNotAvailableError();
  return error;
};

// Numeric(10, 2) takes the price as exact text, never as a float; Zod already allowed at most 2 decimals.
const toMoney = (value: number): MenuItemRow["basePrice"] => value.toFixed(2) as MenuItemRow["basePrice"];

// Zod already enforced the VarChar length; the cast only adds Prisma's branded column type.
const toColumns = ({ name, basePrice, ...fields }: MenuItemChanges) => ({
  ...fields,
  ...(name === undefined ? {} : { name: name as MenuItemRow["name"] }),
  ...(basePrice === undefined ? {} : { basePrice: toMoney(basePrice) }),
});

export class MenuItemsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findPageOwned(
    restaurantId: string,
    { categoryId, search, isAvailable, isActive }: MenuItemFilters,
    page: PageRequest,
    client: DbClient = this.db,
  ): Promise<{ rows: MenuItemWithCategoryRow[]; totalItems: number }> {
    const matching = client.orm.public.MenuItem.where((item) =>
      and(
        item.restaurantId.eq(restaurantId),
        ...(categoryId === undefined ? [] : [item.categoryId.eq(categoryId)]),
        ...(search === undefined ? [] : [item.name.ilike(containsPattern(search))]),
        ...(isAvailable === undefined ? [] : [item.isAvailable.eq(isAvailable)]),
        ...(isActive === undefined ? [] : [item.isActive.eq(isActive)]),
      ),
    );

    const { totalItems } = await matching.aggregate((aggregate) => ({ totalItems: aggregate.count() }));
    // id breaks ties, so two items with one name keep one order on every page.
    const rows = await matching
      .include("category", (category) => category.select("name"))
      .orderBy([(item) => item.name.asc(), (item) => item.id.asc()])
      .offset(offsetOf(page))
      .limit(page.limit)
      .all();
    return { rows, totalItems };
  }

  async findOwned(restaurantId: string, itemId: string, client: DbClient = this.db): Promise<MenuItemWithCategoryRow | null> {
    const item = await client.orm.public.MenuItem.where({ id: itemId, restaurantId })
      .include("category", (category) => category.select("name"))
      .first();
    return item;
  }

  // Adding an image and deleting the item both wait here, so the image count and the list of files stay true.
  async lockOwned(restaurantId: string, itemId: string, tx: Tx): Promise<boolean> {
    const lock = this.db.raw.sql`
      SELECT id FROM public.menu_items
      WHERE id = ${itemId}::uuid AND restaurant_id = ${restaurantId}::uuid
      FOR NO KEY UPDATE
    `
      .affectedCount()
      .build();
    const { affectedRows } = await tx.execute(lock);
    return affectedRows > 0;
  }

  async findImages(itemIds: readonly string[], client: DbClient = this.db): Promise<MenuItemImageRow[]> {
    if (itemIds.length === 0) return [];
    const images = await client.orm.public.MenuItemImage.where((image) => image.menuItemId.in([...itemIds]))
      .orderBy([(image) => image.displayOrder.asc(), (image) => image.id.asc()])
      .all();
    return images;
  }

  async createImage(
    itemId: string,
    imageKey: string,
    displayOrder: number,
    client: DbClient = this.db,
  ): Promise<MenuItemImageRow> {
    // menu_item_images.id has no database default.
    return client.orm.public.MenuItemImage.create({
      id: randomUUID(),
      menuItemId: itemId,
      imageUrl: imageKey,
      displayOrder,
    });
  }

  async deleteImage(itemId: string, imageId: string, client: DbClient = this.db): Promise<string | null> {
    const deleted = await client.orm.public.MenuItemImage.where({ id: imageId, menuItemId: itemId }).delete();
    return deleted?.imageUrl ?? null;
  }

  async findOptionGroups(itemId: string, client: DbClient = this.db): Promise<MenuItemOptionGroupRow[]> {
    const groups = await client.orm.public.MenuItemOptionGroup.where({ menuItemId: itemId })
      .orderBy([(group) => group.name.asc(), (group) => group.id.asc()])
      .all();
    return groups;
  }

  async findOptionValues(groupIds: readonly string[], client: DbClient = this.db): Promise<MenuItemOptionValueRow[]> {
    if (groupIds.length === 0) return [];
    const values = await client.orm.public.MenuItemOptionValue.where((value) => value.optionGroupId.in([...groupIds]))
      .orderBy([(value) => value.displayOrder.asc(), (value) => value.name.asc()])
      .all();
    return values;
  }

  async create(restaurantId: string, data: NewMenuItem, client: DbClient = this.db): Promise<MenuItemRow> {
    try {
      // menu_items.id has no database default.
      return await client.orm.public.MenuItem.create({
        id: randomUUID(),
        restaurantId,
        categoryId: data.categoryId,
        name: data.name as MenuItemRow["name"],
        description: data.description ?? null,
        basePrice: toMoney(data.basePrice),
        preparationTime: data.preparationTime ?? null,
        isAvailable: data.isAvailable ?? true,
        isActive: data.isActive ?? true,
      });
    } catch (error) {
      throw translateWriteError(error);
    }
  }

  async updateOwned(
    restaurantId: string,
    itemId: string,
    changes: MenuItemChanges,
    client: DbClient = this.db,
  ): Promise<MenuItemRow | null> {
    try {
      return await client.orm.public.MenuItem.where({ id: itemId, restaurantId }).update({
        ...toColumns(changes),
        updatedAt: nowTimestamp(),
      });
    } catch (error) {
      throw translateWriteError(error);
    }
  }

  // Children first: the option values, groups and images reference the item with RESTRICT too.
  async deleteWithChildren(restaurantId: string, itemId: string, client: DbClient = this.db): Promise<number> {
    try {
      const groups = await client.orm.public.MenuItemOptionGroup.where({ menuItemId: itemId }).select("id").all();
      const groupIds = groups.map((group) => group.id);
      if (groupIds.length > 0) {
        await client.orm.public.MenuItemOptionValue.where((value) => value.optionGroupId.in(groupIds)).deleteAndCount();
      }
      await client.orm.public.MenuItemOptionGroup.where({ menuItemId: itemId }).deleteAndCount();
      await client.orm.public.MenuItemImage.where({ menuItemId: itemId }).deleteAndCount();
      return await client.orm.public.MenuItem.where({ id: itemId, restaurantId }).deleteAndCount();
    } catch (error) {
      throw isInCartOrOrder(error) ? new MenuItemInUseError() : error;
    }
  }
}
