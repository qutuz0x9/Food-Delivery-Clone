import { randomUUID } from "node:crypto";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { containsPattern } from "../../common/like-pattern.js";
import { offsetOf, type PageRequest } from "../../common/pagination.js";
import { nowTimestamp } from "../../common/timestamps.js";
import { db as rootDb, type DbClient } from "../../prisma/db.js";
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
}
