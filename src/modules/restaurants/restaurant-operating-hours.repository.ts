import { randomUUID } from "node:crypto";
import type { TimeString } from "@prisma/orm-postgres/target/codec-types";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient } from "../../prisma/db.js";
import { OpenDayNeedsHoursError } from "./restaurants.errors.js";
import type { OperatingHourChanges, OperatingHourInput, OperatingHourRow } from "./restaurants.types.js";

const OPEN_DAY_CONSTRAINT = "restaurant_operating_hours_open_day_has_hours";

const breaksOpenDayCheck = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  // Prisma 8 names a @@check constraint by its name: plus a hash, e.g. ..._open_day_has_hours_6f3be340.
  return sqlState === "23514" && typeof constraint === "string" && constraint.startsWith(OPEN_DAY_CONSTRAINT);
};

const toTime = (value: string | null | undefined): TimeString<6> | null =>
  value === undefined || value === null ? null : (value as TimeString<6>);

const toColumns = ({ opensAt, closesAt, isClosed }: OperatingHourChanges) => ({
  ...(opensAt === undefined ? {} : { opensAt: toTime(opensAt) }),
  ...(closesAt === undefined ? {} : { closesAt: toTime(closesAt) }),
  ...(isClosed === undefined ? {} : { isClosed }),
});

export class RestaurantOperatingHoursRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findByBranch(branchId: string, client: DbClient = this.db): Promise<OperatingHourRow[]> {
    const hours = await client.orm.public.RestaurantOperatingHour.where({ branchId })
      .orderBy((hour) => hour.dayOfWeek.asc())
      .all();
    return hours;
  }

  async deleteByBranch(branchId: string, client: DbClient = this.db): Promise<number> {
    return client.orm.public.RestaurantOperatingHour.where({ branchId }).deleteAndCount();
  }

  async createWeek(
    branchId: string,
    week: readonly OperatingHourInput[],
    client: DbClient = this.db,
  ): Promise<OperatingHourRow[]> {
    // restaurant_operating_hours.id has no database default.
    const created = await client.orm.public.RestaurantOperatingHour.createAll(
      week.map((day) => ({
        id: randomUUID(),
        branchId,
        dayOfWeek: day.dayOfWeek,
        opensAt: toTime(day.opensAt),
        closesAt: toTime(day.closesAt),
        isClosed: day.isClosed,
      })),
    );
    return created.toSorted((a, b) => a.dayOfWeek - b.dayOfWeek);
  }

  async updateOwned(
    branchId: string,
    operatingHourId: string,
    changes: OperatingHourChanges,
    client: DbClient = this.db,
  ): Promise<OperatingHourRow | null> {
    try {
      return await client.orm.public.RestaurantOperatingHour.where({ id: operatingHourId, branchId }).update({
        ...toColumns(changes),
        updatedAt: nowTimestamp(),
      });
    } catch (error) {
      throw breaksOpenDayCheck(error) ? new OpenDayNeedsHoursError() : error;
    }
  }
}
