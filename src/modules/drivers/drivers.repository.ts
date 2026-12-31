import { randomUUID } from "node:crypto";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import { LicenseNumberInUseError, NationalIdInUseError, PlateNumberInUseError } from "./drivers.errors.js";
import {
  DRIVER_AVAILABILITY_STATUSES,
  DRIVER_STATUSES,
  type AdminDriverRow,
  type DriverAvailabilityRow,
  type DriverProfileChanges,
  type DriverRow,
  type DriverStatusChange,
  type DriverVehicleRow,
  type DriverWithRelationsRow,
  type NewDriverProfile,
  type NewVehicle,
} from "./drivers.types.js";
import type { UpdateAvailabilityInput, UpdateVehicleInput } from "./drivers.validation.js";

const uniqueViolationConstraint = (error: unknown): string | null => {
  if (typeof error !== "object" || error === null) return null;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  return sqlState === "23505" && typeof constraint === "string" ? constraint : null;
};

const toDriverConflict = (error: unknown): unknown => {
  const constraint = uniqueViolationConstraint(error);
  if (constraint === "drivers_national_id_key") return new NationalIdInUseError();
  if (constraint === "drivers_license_number_key") return new LicenseNumberInUseError();
  if (constraint === "driver_vehicles_plate_number_key") return new PlateNumberInUseError();
  return error;
};

export type NewDriver = Omit<NewDriverProfile, "vehicle">;

// Zod already enforced the VarChar lengths; the casts only add Prisma's branded column types.
const toDriverColumns = (data: NewDriver) => ({
  userId: data.userId,
  firstName: data.firstName as DriverRow["firstName"],
  lastName: data.lastName as DriverRow["lastName"],
  dateOfBirth: data.dateOfBirth as DriverRow["dateOfBirth"],
  nationalId: data.nationalId as DriverRow["nationalId"],
  licenseNumber: data.licenseNumber as DriverRow["licenseNumber"],
  licenseExpiryDate: data.licenseExpiryDate as DriverRow["licenseExpiryDate"],
  workingCityId: data.workingCityId,
});

const toChangedColumns = (changes: DriverProfileChanges) => ({
  ...(changes.firstName === undefined ? {} : { firstName: changes.firstName as DriverRow["firstName"] }),
  ...(changes.lastName === undefined ? {} : { lastName: changes.lastName as DriverRow["lastName"] }),
  ...(changes.dateOfBirth === undefined ? {} : { dateOfBirth: changes.dateOfBirth as DriverRow["dateOfBirth"] }),
  ...(changes.licenseNumber === undefined
    ? {}
    : { licenseNumber: changes.licenseNumber as DriverRow["licenseNumber"] }),
  ...(changes.licenseExpiryDate === undefined
    ? {}
    : { licenseExpiryDate: changes.licenseExpiryDate as DriverRow["licenseExpiryDate"] }),
  ...(changes.workingCityId === undefined ? {} : { workingCityId: changes.workingCityId }),
});

const toVehicleColumns = (data: NewVehicle) => ({
  vehicleType: data.vehicleType,
  brand: data.brand as DriverVehicleRow["brand"],
  model: data.model as DriverVehicleRow["model"],
  color: (data.color ?? null) as DriverVehicleRow["color"],
  plateNumber: (data.plateNumber ?? null) as DriverVehicleRow["plateNumber"],
  manufactureYear: data.manufactureYear ?? null,
  insuranceExpiryDate: (data.insuranceExpiryDate ?? null) as DriverVehicleRow["insuranceExpiryDate"],
});

const toChangedVehicleColumns = (changes: UpdateVehicleInput) => ({
  ...(changes.vehicleType === undefined ? {} : { vehicleType: changes.vehicleType }),
  ...(changes.brand === undefined ? {} : { brand: changes.brand as DriverVehicleRow["brand"] }),
  ...(changes.model === undefined ? {} : { model: changes.model as DriverVehicleRow["model"] }),
  ...(changes.color === undefined ? {} : { color: changes.color as DriverVehicleRow["color"] }),
  ...(changes.plateNumber === undefined ? {} : { plateNumber: changes.plateNumber as DriverVehicleRow["plateNumber"] }),
  ...(changes.manufactureYear === undefined ? {} : { manufactureYear: changes.manufactureYear }),
  ...(changes.insuranceExpiryDate === undefined
    ? {}
    : { insuranceExpiryDate: changes.insuranceExpiryDate as DriverVehicleRow["insuranceExpiryDate"] }),
});

export class DriversRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async createDriver(data: NewDriver, client: DbClient = this.db): Promise<DriverRow> {
    try {
      // drivers.id has no database default.
      return await client.orm.public.Driver.create({
        id: randomUUID(),
        ...toDriverColumns(data),
        status: DRIVER_STATUSES.pending,
        availabilityStatus: DRIVER_AVAILABILITY_STATUSES.offline,
      });
    } catch (error) {
      throw toDriverConflict(error);
    }
  }

  async createVehicle(driverId: string, data: NewVehicle, client: DbClient = this.db): Promise<DriverVehicleRow> {
    try {
      return await client.orm.public.DriverVehicle.create({
        id: randomUUID(),
        driverId,
        ...toVehicleColumns(data),
        isActive: true,
      });
    } catch (error) {
      throw toDriverConflict(error);
    }
  }

  async updateProfile(userId: string, changes: DriverProfileChanges, client: DbClient = this.db): Promise<void> {
    try {
      await client.orm.public.Driver.where({ userId }).updateAndCount({
        ...toChangedColumns(changes),
        updatedAt: nowTimestamp(),
      });
    } catch (error) {
      throw toDriverConflict(error);
    }
  }

  async findByUserId(userId: string, client: DbClient = this.db): Promise<DriverWithRelationsRow | null> {
    const driver = await client.orm.public.Driver.where({ userId })
      .where((d) => d.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber"))
      .include("workingCity", (city) => city.select("id", "name", "country"))
      .first();
    return driver;
  }

  async findAvailability(userId: string, client: DbClient = this.db): Promise<DriverAvailabilityRow | null> {
    const driver = await client.orm.public.Driver.where({ userId }).select("id", "status", "availabilityStatus").first();
    return driver;
  }

  // The rules are part of the write: dispatch or an admin may change the same row at the same moment.
  async setAvailabilityIfAllowed(
    userId: string,
    availabilityStatus: UpdateAvailabilityInput["availabilityStatus"],
    client: DbClient = this.db,
  ): Promise<boolean> {
    const changed = await client.orm.public.Driver.where({ userId, status: DRIVER_STATUSES.active })
      .where((d) => d.availabilityStatus.neq(DRIVER_AVAILABILITY_STATUSES.busy))
      .updateAndCount({ availabilityStatus, updatedAt: nowTimestamp() });
    return changed === 1;
  }

  // Two status changes at once must each record the status they really replaced in audit_log.old_value.
  async lockById(driverId: string, tx: Tx): Promise<void> {
    const lock = this.db.raw.sql`SELECT id FROM public.drivers WHERE id = ${driverId}::uuid FOR NO KEY UPDATE`
      .affectedCount()
      .build();
    await tx.execute(lock);
  }

  async findProfileImage(driverId: string, client: DbClient = this.db): Promise<string | null> {
    const driver = await client.orm.public.Driver.where({ id: driverId }).select("profileImageUrl").first();
    return driver?.profileImageUrl ?? null;
  }

  async updateProfileImage(driverId: string, imageKey: string, client: DbClient = this.db): Promise<void> {
    await client.orm.public.Driver.where({ id: driverId }).updateAndCount({
      profileImageUrl: imageKey,
      updatedAt: nowTimestamp(),
    });
  }

  async findSummaryForAdmin(driverId: string, client: DbClient = this.db): Promise<AdminDriverRow | null> {
    const driver = await client.orm.public.Driver.where({ id: driverId })
      .where((d) => d.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber", "accountStatus"))
      .include("workingCity", (city) => city.select("id", "name", "country"))
      .first();
    return driver;
  }

  async setStatus(driverId: string, change: DriverStatusChange, client: DbClient = this.db): Promise<void> {
    await client.orm.public.Driver.where({ id: driverId }).updateAndCount({ ...change, updatedAt: nowTimestamp() });
  }

  async findActiveVehicle(driverId: string, client: DbClient = this.db): Promise<DriverVehicleRow | null> {
    const vehicle = await client.orm.public.DriverVehicle.where({ driverId, isActive: true }).first();
    return vehicle;
  }

  async findVehicles(driverId: string, client: DbClient = this.db): Promise<DriverVehicleRow[]> {
    const vehicles = await client.orm.public.DriverVehicle.where({ driverId })
      .orderBy([(v) => v.createdAt.desc(), (v) => v.id.asc()])
      .all();
    // The ORM can't order by a boolean; the sort is stable, so the rest stays newest first.
    return vehicles.toSorted((a, b) => Number(b.isActive) - Number(a.isActive));
  }

  async findVehicleByPlate(
    driverId: string,
    plateNumber: string,
    client: DbClient = this.db,
  ): Promise<DriverVehicleRow | null> {
    const vehicle = await client.orm.public.DriverVehicle.where({
      driverId,
      plateNumber: plateNumber as NonNullable<DriverVehicleRow["plateNumber"]>,
    }).first();
    return vehicle;
  }

  async deactivateVehicles(driverId: string, client: DbClient = this.db): Promise<void> {
    await client.orm.public.DriverVehicle.where({ driverId, isActive: true }).updateAndCount({ isActive: false });
  }

  // A full replace, like a new vehicle: an optional field that wasn't sent is cleared.
  async reactivateVehicle(
    driverId: string,
    vehicleId: string,
    data: NewVehicle,
    client: DbClient = this.db,
  ): Promise<DriverVehicleRow | null> {
    const vehicle = await client.orm.public.DriverVehicle.where({ id: vehicleId, driverId }).update({
      ...toVehicleColumns(data),
      isActive: true,
    });
    return vehicle;
  }

  async updateVehicle(
    driverId: string,
    vehicleId: string,
    changes: UpdateVehicleInput,
    client: DbClient = this.db,
  ): Promise<DriverVehicleRow | null> {
    try {
      const vehicle = await client.orm.public.DriverVehicle.where({ id: vehicleId, driverId }).update(
        toChangedVehicleColumns(changes),
      );
      return vehicle;
    } catch (error) {
      throw toDriverConflict(error);
    }
  }
}
