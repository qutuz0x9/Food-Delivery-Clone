import { randomUUID } from "node:crypto";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient } from "../../prisma/db.js";
import { CuisineNameInUseError } from "./restaurants.errors.js";
import type { CuisineChanges, CuisineRow, NewCuisine } from "./restaurants.types.js";

const NAME_CONSTRAINT = "restaurant_categories_restaurant_id_name_key";

const isNameTaken = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  return sqlState === "23505" && constraint === NAME_CONSTRAINT;
};

// Zod already enforced the VarChar length; the cast only adds Prisma's branded column type.
const toColumns = ({ name, isActive }: CuisineChanges) => ({
  ...(name === undefined ? {} : { name: name as CuisineRow["name"] }),
  ...(isActive === undefined ? {} : { isActive }),
});

export class RestaurantCuisinesRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findAllOwned(restaurantId: string, client: DbClient = this.db): Promise<CuisineRow[]> {
    const cuisines = await client.orm.public.RestaurantCategory.where({ restaurantId })
      .orderBy((cuisine) => cuisine.createdAt.asc())
      .orderBy((cuisine) => cuisine.id.asc())
      .all();
    return cuisines;
  }

  async create(restaurantId: string, data: NewCuisine, client: DbClient = this.db): Promise<CuisineRow> {
    try {
      // restaurant_categories.id has no database default.
      return await client.orm.public.RestaurantCategory.create({
        id: randomUUID(),
        restaurantId,
        name: data.name as CuisineRow["name"],
        isActive: data.isActive ?? true,
      });
    } catch (error) {
      throw isNameTaken(error) ? new CuisineNameInUseError() : error;
    }
  }

  async updateOwned(
    restaurantId: string,
    cuisineId: string,
    changes: CuisineChanges,
    client: DbClient = this.db,
  ): Promise<CuisineRow | null> {
    try {
      return await client.orm.public.RestaurantCategory.where({ id: cuisineId, restaurantId }).update({
        ...toColumns(changes),
        updatedAt: nowTimestamp(),
      });
    } catch (error) {
      throw isNameTaken(error) ? new CuisineNameInUseError() : error;
    }
  }

  async deleteOwned(restaurantId: string, cuisineId: string, client: DbClient = this.db): Promise<number> {
    return client.orm.public.RestaurantCategory.where({ id: cuisineId, restaurantId }).deleteAndCount();
  }
}
