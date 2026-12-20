import { randomUUID } from "node:crypto";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import { BranchLabelInUseError } from "./restaurants.errors.js";
import {
  BRANCH_AVAILABILITY_STATUSES,
  type BranchChanges,
  type BranchRow,
  type BranchWithCityRow,
  type NewBranch,
} from "./restaurants.types.js";

const LABEL_CONSTRAINT = "restaurant_branches_restaurant_id_label_key";

const isLabelTaken = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  return sqlState === "23505" && constraint === LABEL_CONSTRAINT;
};

const toNumeric = (value: number): BranchRow["latitude"] => String(value) as BranchRow["latitude"];

// Zod already enforced the VarChar length; the cast only adds Prisma's branded column type.
const toColumns = ({ label, latitude, longitude, ...fields }: BranchChanges) => ({
  ...fields,
  ...(label === undefined ? {} : { label: label as BranchRow["label"] }),
  ...(latitude === undefined ? {} : { latitude: toNumeric(latitude) }),
  ...(longitude === undefined ? {} : { longitude: toNumeric(longitude) }),
});

export class RestaurantBranchesRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findOwned(restaurantId: string, branchId: string, client: DbClient = this.db): Promise<BranchWithCityRow | null> {
    const branch = await client.orm.public.RestaurantBranch.where({ id: branchId, restaurantId })
      .include("city", (city) => city.select("id", "name", "country"))
      .first();
    return branch;
  }

  async isOwned(restaurantId: string, branchId: string, client: DbClient = this.db): Promise<boolean> {
    const branch = await client.orm.public.RestaurantBranch.where({ id: branchId, restaurantId }).select("id").first();
    return branch !== null;
  }

  // Two writes to one branch's hours at once would both pass a delete and collide on the (branch, day) unique key.
  async lockOwned(restaurantId: string, branchId: string, tx: Tx): Promise<boolean> {
    const lock = this.db.raw.sql`
      SELECT id FROM public.restaurant_branches
      WHERE id = ${branchId}::uuid AND restaurant_id = ${restaurantId}::uuid
      FOR NO KEY UPDATE
    `
      .affectedCount()
      .build();
    const { affectedRows } = await tx.execute(lock);
    return affectedRows > 0;
  }

  async findAllOwned(restaurantId: string, client: DbClient = this.db): Promise<BranchWithCityRow[]> {
    const branches = await client.orm.public.RestaurantBranch.where({ restaurantId })
      .include("city", (city) => city.select("id", "name", "country"))
      .orderBy((branch) => branch.createdAt.asc())
      .orderBy((branch) => branch.id.asc())
      .all();
    return branches;
  }

  async create(restaurantId: string, data: NewBranch, client: DbClient = this.db): Promise<BranchRow> {
    try {
      // restaurant_branches.id has no database default.
      return await client.orm.public.RestaurantBranch.create({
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
    } catch (error) {
      throw isLabelTaken(error) ? new BranchLabelInUseError() : error;
    }
  }

  async updateOwned(
    restaurantId: string,
    branchId: string,
    changes: BranchChanges,
    client: DbClient = this.db,
  ): Promise<number> {
    try {
      return await client.orm.public.RestaurantBranch.where({ id: branchId, restaurantId }).updateAndCount({
        ...toColumns(changes),
        updatedAt: nowTimestamp(),
      });
    } catch (error) {
      throw isLabelTaken(error) ? new BranchLabelInUseError() : error;
    }
  }
}
