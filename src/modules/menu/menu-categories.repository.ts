import { randomUUID } from "node:crypto";
import type { Db, DbClient } from "../../prisma/db.js";
import { MenuCategoryHasItemsError, MenuCategoryNameInUseError } from "./menu.errors.js";
import type { MenuCategoryChanges, MenuCategoryRow, NewMenuCategory } from "./menu.types.js";

const ACTIVE_NAME_INDEX = "menu_categories_active_name_unique";
const ITEM_CATEGORY_FK = "menu_items_category_id_restaurant_id_fkey";

const violation = (error: unknown): { sqlState?: unknown; constraint?: unknown } =>
  typeof error === "object" && error !== null ? (error as { sqlState?: unknown; constraint?: unknown }) : {};

// Prisma 8 names a partial unique index by its name: plus a hash, e.g. ..._active_name_unique_a241d28a.
const isActiveNameTaken = (error: unknown): boolean => {
  const { sqlState, constraint } = violation(error);
  return sqlState === "23505" && typeof constraint === "string" && constraint.startsWith(ACTIVE_NAME_INDEX);
};

// 23001 restrict_violation: the FK is ON DELETE RESTRICT (NO ACTION would raise 23503 instead).
const stillHasItems = (error: unknown): boolean => {
  const { sqlState, constraint } = violation(error);
  return sqlState === "23001" && constraint === ITEM_CATEGORY_FK;
};

// Zod already enforced the VarChar length; the cast only adds Prisma's branded column type.
const toColumns = ({ name, displayOrder, isActive }: MenuCategoryChanges) => ({
  ...(name === undefined ? {} : { name: name as MenuCategoryRow["name"] }),
  ...(displayOrder === undefined ? {} : { displayOrder }),
  ...(isActive === undefined ? {} : { isActive }),
});

export class MenuCategoriesRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findAllOwned(restaurantId: string, client: DbClient = this.db): Promise<MenuCategoryRow[]> {
    // Ascending order puts a null displayOrder last in PostgreSQL.
    const categories = await client.orm.public.MenuCategory.where({ restaurantId })
      .orderBy((category) => category.displayOrder.asc())
      .orderBy((category) => category.createdAt.asc())
      .orderBy((category) => category.id.asc())
      .all();
    return categories;
  }

  async findOwned(restaurantId: string, categoryId: string, client: DbClient = this.db): Promise<MenuCategoryRow | null> {
    const category = await client.orm.public.MenuCategory.where({ id: categoryId, restaurantId }).first();
    return category;
  }

  async create(restaurantId: string, data: NewMenuCategory, client: DbClient = this.db): Promise<MenuCategoryRow> {
    try {
      // menu_categories.id has no database default.
      return await client.orm.public.MenuCategory.create({
        id: randomUUID(),
        restaurantId,
        name: data.name as MenuCategoryRow["name"],
        displayOrder: data.displayOrder ?? null,
        isActive: data.isActive ?? true,
      });
    } catch (error) {
      throw isActiveNameTaken(error) ? new MenuCategoryNameInUseError() : error;
    }
  }

  async updateOwned(
    restaurantId: string,
    categoryId: string,
    changes: MenuCategoryChanges,
    client: DbClient = this.db,
  ): Promise<MenuCategoryRow | null> {
    try {
      return await client.orm.public.MenuCategory.where({ id: categoryId, restaurantId }).update(toColumns(changes));
    } catch (error) {
      throw isActiveNameTaken(error) ? new MenuCategoryNameInUseError() : error;
    }
  }

  async deleteOwned(restaurantId: string, categoryId: string, client: DbClient = this.db): Promise<number> {
    try {
      return await client.orm.public.MenuCategory.where({ id: categoryId, restaurantId }).deleteAndCount();
    } catch (error) {
      throw stillHasItems(error) ? new MenuCategoryHasItemsError() : error;
    }
  }
}
