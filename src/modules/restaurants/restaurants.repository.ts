import { randomUUID } from "node:crypto";
import { db as rootDb, type DbClient } from "../../prisma/db.js";
import {
  BRANCH_AVAILABILITY_STATUSES,
  RESTAURANT_STATUSES,
  type BranchRow,
  type BranchWithCityRow,
  type NewBranch,
  type NewRestaurant,
  type RestaurantRow,
  type RestaurantWithUserRow,
} from "./restaurants.types.js";

const toNumeric = (value: number): BranchRow["latitude"] => String(value) as BranchRow["latitude"];

export class RestaurantsRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  // Raw SQL: the ORM has no DISTINCT, and Restaurant declares no relation to its branches.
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

  async findByUserId(userId: string, client: DbClient = this.db): Promise<RestaurantWithUserRow | null> {
    const restaurant = await client.orm.public.Restaurant.where({ userId })
      .where((r) => r.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber"))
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
