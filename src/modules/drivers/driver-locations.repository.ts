import type { TimestampString } from "@prisma/orm-postgres/target/codec-types";
import type { Db, DbClient } from "../../prisma/db.js";
import { LocationAlreadyRecordedError } from "./drivers.errors.js";
import type { DriverLocationRow, NewDriverLocation } from "./drivers.types.js";

const isDuplicateTime = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  return sqlState === "23505" && constraint === "driver_locations_pkey";
};

const toNumeric = (value: number): DriverLocationRow["latitude"] => String(value) as DriverLocationRow["latitude"];

const toSpeed = (value: number | null | undefined): DriverLocationRow["speed"] =>
  value === null || value === undefined ? null : (String(value) as NonNullable<DriverLocationRow["speed"]>);

export class DriverLocationsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async create(driverId: string, location: NewDriverLocation, client: DbClient = this.db): Promise<void> {
    try {
      await client.orm.public.DriverLocation.create({
        driverId,
        latitude: toNumeric(location.latitude),
        longitude: toNumeric(location.longitude),
        heading: location.heading ?? null,
        speed: toSpeed(location.speed),
        recordedAt: location.recordedAt as TimestampString<6>,
      });
    } catch (error) {
      throw isDuplicateTime(error) ? new LocationAlreadyRecordedError() : error;
    }
  }
}
