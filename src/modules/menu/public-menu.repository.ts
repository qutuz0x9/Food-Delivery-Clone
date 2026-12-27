import { and } from "@prisma/orm-postgres/orm-client";
import { containsPattern } from "../../common/like-pattern.js";
import { offsetOf, type PageRequest } from "../../common/pagination.js";
import { db as rootDb, type DbClient } from "../../prisma/db.js";
import type {
  MenuCategoryRow,
  MenuItemRow,
  PublicMenuItemFilters,
  PublicMenuItemRow,
} from "./menu.types.js";

const toPublicItemRow = (
  item: MenuItemRow & {
    readonly category: Pick<MenuCategoryRow, "name"> | null;
    readonly restaurant: { readonly name: string } | null;
  },
): PublicMenuItemRow => ({
  id: item.id,
  name: item.name,
  description: item.description,
  basePrice: item.basePrice,
  isAvailable: item.isAvailable,
  preparationTime: item.preparationTime,
  categoryId: item.categoryId,
  categoryName: item.category?.name ?? "",
  restaurantId: item.restaurantId,
  restaurantName: item.restaurant?.name ?? "",
});

export class PublicMenuRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  async isRestaurantPublic(restaurantId: string, client: DbClient = this.db): Promise<boolean> {
    const restaurant = await client.orm.public.Restaurant.where({ id: restaurantId, status: "approved" })
      .where((r) =>
        and(
          r.user.some((user) => and(user.accountStatus.eq("active"), user.deletedAt.isNull())),
          r.branches.some((branch) => branch.isActive.eq(true)),
        ),
      )
      .select("id")
      .first();
    return restaurant !== null;
  }

  async findActiveCategoriesByRestaurant(
    restaurantId: string,
    client: DbClient = this.db,
  ): Promise<MenuCategoryRow[]> {
    // Ascending order puts a null displayOrder last in PostgreSQL.
    return client.orm.public.MenuCategory.where({ restaurantId, isActive: true })
      .orderBy((category) => category.displayOrder.asc())
      .orderBy((category) => category.createdAt.asc())
      .orderBy((category) => category.id.asc())
      .all();
  }

  async findActiveItemsByRestaurant(restaurantId: string, client: DbClient = this.db): Promise<MenuItemRow[]> {
    return client.orm.public.MenuItem.where({ restaurantId, isActive: true })
      .orderBy([(item) => item.name.asc(), (item) => item.id.asc()])
      .all();
  }

  // Raw SQL: filters across menu_items, menu_categories, restaurants, users and EXISTS(restaurant_branches) with accurate pagination count.
  async searchPublicItems(
    filters: PublicMenuItemFilters,
    page: PageRequest,
    client: DbClient = this.db,
  ): Promise<{ rows: PublicMenuItemRow[]; totalItems: number }> {
    const searchPattern = filters.search === undefined ? "" : containsPattern(filters.search);
    const restaurantId = filters.restaurantId ?? "";
    const categoryId = filters.categoryId ?? "";
    const minPrice = filters.minPrice === undefined ? "" : String(filters.minPrice);
    const maxPrice = filters.maxPrice === undefined ? "" : String(filters.maxPrice);

    const countPlan = rootDb.raw.sql`
      SELECT COUNT(*)::int AS total_items
      FROM public.menu_items mi
      JOIN public.menu_categories mc ON mc.id = mi.category_id AND mc.restaurant_id = mi.restaurant_id
      JOIN public.restaurants r ON r.id = mi.restaurant_id
      JOIN identity.users u ON u.id = r.user_id
      WHERE mi.is_active
        AND mi.is_available
        AND mc.is_active
        AND r.status = 'approved'
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM public.restaurant_branches b WHERE b.restaurant_id = r.id AND b.is_active
        )
        AND (${searchPattern}::text = '' OR mi.name ILIKE ${searchPattern}::text ESCAPE '\\' OR COALESCE(mi.description, '') ILIKE ${searchPattern}::text ESCAPE '\\')
        AND (${restaurantId}::text = '' OR mi.restaurant_id = NULLIF(${restaurantId}::text, '')::uuid)
        AND (${categoryId}::text = '' OR mi.category_id = NULLIF(${categoryId}::text, '')::uuid)
        AND (${minPrice}::text = '' OR mi.base_price >= NULLIF(${minPrice}::text, '')::numeric)
        AND (${maxPrice}::text = '' OR mi.base_price <= NULLIF(${maxPrice}::text, '')::numeric)
    `
      .returnsRow({ total_items: "pg/int4@1" })
      .build();

    const countRows = await ("runtime" in client ? client.runtime().query(countPlan) : client.query(countPlan));
    const totalItems = countRows[0]?.total_items ?? 0;
    if (totalItems === 0) return { rows: [], totalItems: 0 };

    const idsPlan = rootDb.raw.sql`
      SELECT mi.id AS id
      FROM public.menu_items mi
      JOIN public.menu_categories mc ON mc.id = mi.category_id AND mc.restaurant_id = mi.restaurant_id
      JOIN public.restaurants r ON r.id = mi.restaurant_id
      JOIN identity.users u ON u.id = r.user_id
      WHERE mi.is_active
        AND mi.is_available
        AND mc.is_active
        AND r.status = 'approved'
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM public.restaurant_branches b WHERE b.restaurant_id = r.id AND b.is_active
        )
        AND (${searchPattern}::text = '' OR mi.name ILIKE ${searchPattern}::text ESCAPE '\\' OR COALESCE(mi.description, '') ILIKE ${searchPattern}::text ESCAPE '\\')
        AND (${restaurantId}::text = '' OR mi.restaurant_id = NULLIF(${restaurantId}::text, '')::uuid)
        AND (${categoryId}::text = '' OR mi.category_id = NULLIF(${categoryId}::text, '')::uuid)
        AND (${minPrice}::text = '' OR mi.base_price >= NULLIF(${minPrice}::text, '')::numeric)
        AND (${maxPrice}::text = '' OR mi.base_price <= NULLIF(${maxPrice}::text, '')::numeric)
      ORDER BY mi.name ASC, mi.id ASC
      OFFSET ${offsetOf(page)}
      LIMIT ${page.limit}
    `
      .returnsRow({ id: "pg/uuid@1" })
      .build();

    const idRows = await ("runtime" in client ? client.runtime().query(idsPlan) : client.query(idsPlan));
    const ids = idRows.map((row) => row.id);
    if (ids.length === 0) return { rows: [], totalItems };

    const items = await client.orm.public.MenuItem.where((item) => item.id.in(ids))
      .include("category", (category) => category.select("name"))
      .include("restaurant", (restaurant) => restaurant.select("name"))
      .all();

    const itemById = new Map(items.map((item) => [item.id, item]));
    const rows: PublicMenuItemRow[] = [];
    for (const id of ids) {
      const item = itemById.get(id);
      if (!item) continue;
      rows.push(toPublicItemRow(item));
    }
    return { rows, totalItems };
  }

  private visibleItems(client: DbClient) {
    return client.orm.public.MenuItem.where({ isActive: true }).where((m) =>
      and(
        m.category.some((c) => c.isActive.eq(true)),
        m.restaurant.some((r) =>
          and(
            r.status.eq("approved"),
            r.user.some((u) => and(u.accountStatus.eq("active"), u.deletedAt.isNull())),
            r.branches.some((b) => b.isActive.eq(true)),
          ),
        ),
      ),
    );
  }

  async findOrderableItemIds(menuItemIds: readonly string[], client: DbClient = this.db): Promise<string[]> {
    if (menuItemIds.length === 0) return [];
    const items = await this.visibleItems(client)
      .where({ isAvailable: true })
      .where((m) => m.id.in([...menuItemIds]))
      .select("id")
      .all();
    return items.map((item) => item.id);
  }

  async findPublicItemById(menuItemId: string, client: DbClient = this.db): Promise<PublicMenuItemRow | null> {
    const item = await this.visibleItems(client)
      .where({ id: menuItemId })
      .include("category", (category) => category.select("name"))
      .include("restaurant", (restaurant) => restaurant.select("name"))
      .first();
    return item ? toPublicItemRow(item) : null;
  }
}
