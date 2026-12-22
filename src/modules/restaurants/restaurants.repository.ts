import { randomUUID } from "node:crypto";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { containsPattern, exactPattern } from "../../common/like-pattern.js";
import { offsetOf, type PageRequest } from "../../common/pagination.js";
import { nowTimestamp } from "../../common/timestamps.js";
import { db as rootDb, type DbClient, type Tx } from "../../prisma/db.js";
import {
  BRANCH_AVAILABILITY_STATUSES,
  RESTAURANT_STATUSES,
  type AdminRestaurantDetailRow,
  type AdminRestaurantFilters,
  type AdminRestaurantRow,
  type BranchRow,
  type BranchWithCityRow,
  type NewBranch,
  type NewRestaurant,
  type OperatingHourRow,
  type PublicRestaurantDetailRow,
  type PublicRestaurantFilters,
  type PublicRestaurantSummaryRow,
  type RestaurantProfileChanges,
  type RestaurantRow,
  type RestaurantWithUserRow,
} from "./restaurants.types.js";

const toNumeric = (value: number): BranchRow["latitude"] => String(value) as BranchRow["latitude"];

const toAmount = (value: number): RestaurantRow["deliveryFee"] => String(value) as RestaurantRow["deliveryFee"];

// Zod already enforced the VarChar length and the Numeric(10, 2) range; the casts only add Prisma's branded types.
const toChangedColumns = (changes: RestaurantProfileChanges) => ({
  ...(changes.name === undefined ? {} : { name: changes.name as RestaurantRow["name"] }),
  ...(changes.description === undefined ? {} : { description: changes.description }),
  ...(changes.minimumOrderAmount === undefined ? {} : { minimumOrderAmount: toAmount(changes.minimumOrderAmount) }),
  ...(changes.deliveryFee === undefined ? {} : { deliveryFee: toAmount(changes.deliveryFee) }),
  ...(changes.estimatedDeliveryTime === undefined ? {} : { estimatedDeliveryTime: changes.estimatedDeliveryTime }),
});

export class RestaurantsRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  // Raw SQL: the ORM has no DISTINCT.
  async findPublicCuisineNames(client: DbClient = this.db): Promise<string[]> {
    const plan = rootDb.raw.sql`
      SELECT DISTINCT rc.name AS name
      FROM public.restaurant_categories rc
      JOIN public.restaurants r ON r.id = rc.restaurant_id
      JOIN identity.users u ON u.id = r.user_id
      WHERE rc.is_active
        AND r.status = 'approved'
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM public.restaurant_branches b WHERE b.restaurant_id = r.id AND b.is_active
        )
      ORDER BY rc.name
    `
      .returnsRow({ name: "sql/varchar@1" })
      .build();

    // The db client runs a plan through its runtime; a transaction client runs it itself.
    const rows = await ("runtime" in client ? client.runtime().query(plan) : client.query(plan));
    return rows.map((row) => row.name);
  }

  async createRestaurant(data: NewRestaurant, client: DbClient = this.db): Promise<RestaurantRow> {
    // restaurants.id has no database default.
    return client.orm.public.Restaurant.create({
      id: randomUUID(),
      userId: data.userId,
      // Zod already enforced the VarChar length; the cast only adds Prisma's branded column type.
      name: data.name as RestaurantRow["name"],
      description: data.description ?? null,
      status: RESTAURANT_STATUSES.pending,
    });
  }

  async createBranch(restaurantId: string, data: NewBranch, client: DbClient = this.db): Promise<BranchRow> {
    return client.orm.public.RestaurantBranch.create({
      id: randomUUID(),
      restaurantId,
      cityId: data.cityId,
      label: data.label as BranchRow["label"],
      street: data.street,
      building: data.building ?? null,
      latitude: toNumeric(data.latitude),
      longitude: toNumeric(data.longitude),
      availabilityStatus: BRANCH_AVAILABILITY_STATUSES.closed,
      isActive: true,
    });
  }

  async updateProfile(userId: string, changes: RestaurantProfileChanges, client: DbClient = this.db): Promise<void> {
    await client.orm.public.Restaurant.where({ userId }).updateAndCount({
      ...toChangedColumns(changes),
      updatedAt: nowTimestamp(),
    });
  }

  // Two logo uploads at once wait here, so each one reads the logo the other just saved and deletes the right file.
  async lockById(restaurantId: string, tx: Tx): Promise<void> {
    const lock = rootDb.raw.sql`SELECT id FROM public.restaurants WHERE id = ${restaurantId}::uuid FOR NO KEY UPDATE`
      .affectedCount()
      .build();
    await tx.execute(lock);
  }

  async findLogo(restaurantId: string, client: DbClient = this.db): Promise<string | null> {
    const restaurant = await client.orm.public.Restaurant.where({ id: restaurantId }).select("logoUrl").first();
    return restaurant?.logoUrl ?? null;
  }

  async updateLogo(restaurantId: string, logoKey: string, client: DbClient = this.db): Promise<void> {
    await client.orm.public.Restaurant.where({ id: restaurantId }).updateAndCount({
      logoUrl: logoKey,
      updatedAt: nowTimestamp(),
    });
  }

  async findByUserId(userId: string, client: DbClient = this.db): Promise<RestaurantWithUserRow | null> {
    const restaurant = await client.orm.public.Restaurant.where({ userId })
      .where((r) => r.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber"))
      .first();
    return restaurant;
  }

  async findForAdmin(
    filters: AdminRestaurantFilters,
    page: PageRequest,
    client: DbClient = this.db,
  ): Promise<{ rows: AdminRestaurantRow[]; totalItems: number }> {
    const { status, accountStatus, cityId, search } = filters;
    const matching = client.orm.public.Restaurant.where((r) =>
      and(
        r.user.some((user) => user.deletedAt.isNull()),
        ...(status === undefined ? [] : [r.status.eq(status)]),
        ...(accountStatus === undefined ? [] : [r.user.some((user) => user.accountStatus.eq(accountStatus))]),
        ...(cityId === undefined ? [] : [r.branches.some((branch) => branch.cityId.eq(cityId))]),
        ...(search === undefined
          ? []
          : [
              or(
                r.name.ilike(containsPattern(search)),
                r.user.some((user) => user.email.ilike(containsPattern(search))),
              ),
            ]),
      ),
    );

    const { totalItems } = await matching.aggregate((aggregate) => ({ totalItems: aggregate.count() }));
    // id breaks ties, so two restaurants created at the same moment keep one order on every page.
    const rows = await matching
      .include("user", (user) => user.select("email", "phoneNumber", "accountStatus"))
      .include("branches", (branches) => branches.count())
      .orderBy([(r) => r.createdAt.desc(), (r) => r.id.desc()])
      .offset(offsetOf(page))
      .limit(page.limit)
      .all();
    return { rows, totalItems };
  }

  // The status check is part of the write: two decisions at once can't both pass it.
  async setStatusIfPending(
    restaurantId: string,
    status: NonNullable<RestaurantRow["status"]>,
    client: DbClient = this.db,
  ): Promise<boolean> {
    const changed = await client.orm.public.Restaurant.where({ id: restaurantId, status: RESTAURANT_STATUSES.pending })
      .where((r) => r.user.some((user) => user.deletedAt.isNull()))
      .updateAndCount({ status, updatedAt: nowTimestamp() });
    return changed === 1;
  }

  async findSummaryForAdmin(restaurantId: string, client: DbClient = this.db): Promise<AdminRestaurantRow | null> {
    const restaurant = await client.orm.public.Restaurant.where({ id: restaurantId })
      .where((r) => r.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber", "accountStatus"))
      .include("branches", (branches) => branches.count())
      .first();
    return restaurant;
  }

  async findByIdForAdmin(restaurantId: string, client: DbClient = this.db): Promise<AdminRestaurantDetailRow | null> {
    const restaurant = await client.orm.public.Restaurant.where({ id: restaurantId })
      .where((r) => r.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber", "accountStatus"))
      .first();
    return restaurant;
  }

  async findBranches(restaurantId: string, client: DbClient = this.db): Promise<BranchWithCityRow[]> {
    const branches = await client.orm.public.RestaurantBranch.where({ restaurantId })
      .include("city", (city) => city.select("id", "name", "country"))
      .orderBy((branch) => branch.createdAt.asc())
      .orderBy((branch) => branch.id.asc())
      .all();
    return branches;
  }

  // Raw SQL: filters across restaurant_categories (no back-relation) and sorts with NULLS LAST.
  async findPublic(
    filters: PublicRestaurantFilters,
    page: PageRequest,
    client: DbClient = this.db,
  ): Promise<{ rows: PublicRestaurantSummaryRow[]; totalItems: number }> {
    const cityId = filters.cityId ?? "";
    const availabilityStatus = filters.availabilityStatus ?? "";
    const cuisinePattern = filters.cuisine === undefined ? "" : exactPattern(filters.cuisine);
    const searchPattern = filters.search === undefined ? "" : containsPattern(filters.search);
    const minRating = filters.minRating === undefined ? "" : String(filters.minRating);
    const maxDeliveryFee = filters.maxDeliveryFee === undefined ? "" : String(filters.maxDeliveryFee);
    const sort = filters.sort;

    const countPlan = rootDb.raw.sql`
      SELECT COUNT(*)::int AS total_items
      FROM public.restaurants r
      JOIN identity.users u ON u.id = r.user_id
      WHERE r.status = 'approved'
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM public.restaurant_branches b
          WHERE b.restaurant_id = r.id
            AND b.is_active
            AND (${cityId}::text = '' OR b.city_id = NULLIF(${cityId}::text, '')::uuid)
            AND (${availabilityStatus}::text = '' OR b.availability_status::text = ${availabilityStatus}::text)
        )
        AND (${cuisinePattern}::text = '' OR EXISTS (
          SELECT 1
          FROM public.restaurant_categories rc
          WHERE rc.restaurant_id = r.id
            AND rc.is_active
            AND rc.name ILIKE ${cuisinePattern}::text ESCAPE '\\'
        ))
        AND (${searchPattern}::text = '' OR r.name ILIKE ${searchPattern}::text ESCAPE '\\')
        AND (${minRating}::text = '' OR COALESCE(r.rating_average, 0) >= NULLIF(${minRating}::text, '')::numeric)
        AND (${maxDeliveryFee}::text = '' OR COALESCE(r.delivery_fee, 0) <= NULLIF(${maxDeliveryFee}::text, '')::numeric)
    `
      .returnsRow({ total_items: "pg/int4@1" })
      .build();

    const countRows = await ("runtime" in client ? client.runtime().query(countPlan) : client.query(countPlan));
    const totalItems = countRows[0]?.total_items ?? 0;
    if (totalItems === 0) return { rows: [], totalItems: 0 };

    const idsPlan = rootDb.raw.sql`
      SELECT r.id AS id
      FROM public.restaurants r
      JOIN identity.users u ON u.id = r.user_id
      WHERE r.status = 'approved'
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM public.restaurant_branches b
          WHERE b.restaurant_id = r.id
            AND b.is_active
            AND (${cityId}::text = '' OR b.city_id = NULLIF(${cityId}::text, '')::uuid)
            AND (${availabilityStatus}::text = '' OR b.availability_status::text = ${availabilityStatus}::text)
        )
        AND (${cuisinePattern}::text = '' OR EXISTS (
          SELECT 1
          FROM public.restaurant_categories rc
          WHERE rc.restaurant_id = r.id
            AND rc.is_active
            AND rc.name ILIKE ${cuisinePattern}::text ESCAPE '\\'
        ))
        AND (${searchPattern}::text = '' OR r.name ILIKE ${searchPattern}::text ESCAPE '\\')
        AND (${minRating}::text = '' OR COALESCE(r.rating_average, 0) >= NULLIF(${minRating}::text, '')::numeric)
        AND (${maxDeliveryFee}::text = '' OR COALESCE(r.delivery_fee, 0) <= NULLIF(${maxDeliveryFee}::text, '')::numeric)
      ORDER BY
        CASE WHEN ${sort}::text = 'rating_desc' THEN COALESCE(r.rating_average, 0) END DESC NULLS LAST,
        CASE WHEN ${sort}::text = 'rating_desc' THEN COALESCE(r.rating_count, 0) END DESC NULLS LAST,
        CASE WHEN ${sort}::text = 'delivery_time_asc' THEN r.estimated_delivery_time END ASC NULLS LAST,
        CASE WHEN ${sort}::text = 'delivery_fee_asc' THEN COALESCE(r.delivery_fee, 0) END ASC NULLS LAST,
        CASE WHEN ${sort}::text = 'name_asc' THEN r.name END ASC NULLS LAST,
        r.id ASC
      OFFSET ${offsetOf(page)}
      LIMIT ${page.limit}
    `
      .returnsRow({ id: "pg/uuid@1" })
      .build();

    const idRows = await ("runtime" in client ? client.runtime().query(idsPlan) : client.query(idsPlan));
    const ids = idRows.map((row) => row.id);
    if (ids.length === 0) return { rows: [], totalItems };

    const restaurants = await client.orm.public.Restaurant.where((r) => r.id.in(ids)).all();
    const branches = await client.orm.public.RestaurantBranch.where({
      isActive: true,
      ...(filters.cityId === undefined ? {} : { cityId: filters.cityId }),
    })
      .where((branch) => branch.restaurantId.in(ids))
      .include("city", (city) => city.select("id", "name", "country"))
      .orderBy([(branch) => branch.createdAt.asc(), (branch) => branch.id.asc()])
      .all();
    const cuisines = await client.orm.public.RestaurantCategory.where({ isActive: true })
      .where((cuisine) => cuisine.restaurantId.in(ids))
      .orderBy([(cuisine) => cuisine.name.asc(), (cuisine) => cuisine.id.asc()])
      .all();

    const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
    const branchesByRestaurant = new Map<string, BranchWithCityRow[]>();
    for (const branch of branches) {
      const list = branchesByRestaurant.get(branch.restaurantId);
      if (list) list.push(branch);
      else branchesByRestaurant.set(branch.restaurantId, [branch]);
    }
    const cuisinesByRestaurant = new Map<string, string[]>();
    for (const cuisine of cuisines) {
      const list = cuisinesByRestaurant.get(cuisine.restaurantId);
      if (list) list.push(cuisine.name);
      else cuisinesByRestaurant.set(cuisine.restaurantId, [cuisine.name]);
    }

    const rows: PublicRestaurantSummaryRow[] = [];
    for (const id of ids) {
      const restaurant = restaurantById.get(id);
      if (!restaurant) continue;
      rows.push({
        restaurant,
        branches: branchesByRestaurant.get(id) ?? [],
        cuisines: cuisinesByRestaurant.get(id) ?? [],
      });
    }
    return { rows, totalItems };
  }

  async findPublicById(restaurantId: string, client: DbClient = this.db): Promise<PublicRestaurantDetailRow | null> {
    const restaurant = await client.orm.public.Restaurant.where({
      id: restaurantId,
      status: RESTAURANT_STATUSES.approved,
    })
      .where((r) =>
        and(
          r.user.some((user) => and(user.accountStatus.eq("active"), user.deletedAt.isNull())),
          r.branches.some((branch) => branch.isActive.eq(true)),
        ),
      )
      .first();
    if (!restaurant) return null;

    const branches = await client.orm.public.RestaurantBranch.where({ restaurantId: restaurant.id, isActive: true })
      .include("city", (city) => city.select("id", "name", "country"))
      .orderBy([(branch) => branch.createdAt.asc(), (branch) => branch.id.asc()])
      .all();

    const branchIds = branches.map((branch) => branch.id);
    const hours =
      branchIds.length === 0
        ? []
        : await client.orm.public.RestaurantOperatingHour.where((hour) => hour.branchId.in(branchIds))
            .orderBy([(hour) => hour.dayOfWeek.asc(), (hour) => hour.id.asc()])
            .all();

    const hoursByBranch = new Map<string, OperatingHourRow[]>();
    for (const hour of hours) {
      const list = hoursByBranch.get(hour.branchId);
      if (list) list.push(hour);
      else hoursByBranch.set(hour.branchId, [hour]);
    }

    const cuisines = await client.orm.public.RestaurantCategory.where({
      restaurantId: restaurant.id,
      isActive: true,
    })
      .orderBy([(cuisine) => cuisine.name.asc(), (cuisine) => cuisine.id.asc()])
      .all();

    const now = nowTimestamp();
    const activePromotions = await client.orm.public.RestaurantPromotion.where({
      restaurantId: restaurant.id,
      isActive: true,
    })
      .where((promotion) => and(promotion.startsAt.lte(now), promotion.endsAt.gte(now)))
      .orderBy([(promotion) => promotion.startsAt.asc(), (promotion) => promotion.id.asc()])
      .all();

    return {
      restaurant,
      branches: branches.map((branch) => ({ branch, operatingHours: hoursByBranch.get(branch.id) ?? [] })),
      cuisines: cuisines.map((cuisine) => cuisine.name),
      activePromotions,
    };
  }
}
