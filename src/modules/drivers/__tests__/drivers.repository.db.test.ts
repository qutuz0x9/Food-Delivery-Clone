import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { LicenseNumberInUseError, NationalIdInUseError, PlateNumberInUseError } from "../drivers.errors.js";
import { DriversRepository, type NewDriver } from "../drivers.repository.js";
import type { NewVehicle } from "../drivers.types.js";

const repository = new DriversRepository(db);

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createUser = async (tx: Tx): Promise<{ id: string; email: string; phoneNumber: string }> => {
  const id = randomUUID();
  const user = await tx.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${uniqueDigits(8)}`,
  });
  return { id: user.id, email: user.email, phoneNumber: user.phoneNumber };
};

const createCity = async (tx: Tx): Promise<{ id: string; name: string }> => {
  const name = `City ${randomUUID()}`;
  const city = await tx.orm.public.City.create({
    id: randomUUID(),
    name: name as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  return { id: city.id, name };
};

const newDriver = (userId: string, cityId: string, overrides: Partial<NewDriver> = {}): NewDriver => ({
  userId,
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  nationalId: uniqueDigits(14),
  licenseNumber: `LIC-${uniqueDigits(10)}`,
  licenseExpiryDate: "2027-08-30",
  workingCityId: cityId,
  ...overrides,
});

const newVehicle = (overrides: Partial<NewVehicle> = {}): NewVehicle => ({
  vehicleType: "motorcycle",
  brand: "Honda",
  model: "CB125",
  plateNumber: `P-${uniqueDigits(10)}`,
  ...overrides,
});

const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
};

afterAll(async () => {
  await db.close();
});

describe("DriversRepository (database)", () => {
  describe("createDriver", () => {
    it("saves the driver as pending and offline", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const city = await createCity(tx);

        const driver = await repository.createDriver(newDriver(user.id, city.id), tx);

        const saved = await tx.orm.public.Driver.where({ id: driver.id }).first();
        expect(saved).toMatchObject({ userId: user.id, status: "pending", availabilityStatus: "offline" });
      });
    });

    it("throws NationalIdInUseError when the national id is taken", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const first = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const second = await createUser(tx);

        const error = await rejectionOf(
          repository.createDriver(newDriver(second.id, city.id, { nationalId: first.nationalId }), tx),
        );

        expect(error).toBeInstanceOf(NationalIdInUseError);
      });
    });

    it("throws LicenseNumberInUseError when the licence number is taken", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const first = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const second = await createUser(tx);

        const error = await rejectionOf(
          repository.createDriver(newDriver(second.id, city.id, { licenseNumber: first.licenseNumber }), tx),
        );

        expect(error).toBeInstanceOf(LicenseNumberInUseError);
      });
    });

    it("rethrows a unique violation it doesn't own unchanged, so it becomes a 500", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const user = await createUser(tx);
        await repository.createDriver(newDriver(user.id, city.id), tx);

        const error = await rejectionOf(repository.createDriver(newDriver(user.id, city.id), tx));

        expect(error).not.toBeInstanceOf(NationalIdInUseError);
        expect(error).toMatchObject({ sqlState: "23505", constraint: "drivers_user_id_key" });
      });
    });
  });

  describe("createVehicle", () => {
    it("saves an active vehicle and stores missing optional fields as null", async () => {
      await withRollback(async (tx) => {
        const driver = await repository.createDriver(newDriver((await createUser(tx)).id, (await createCity(tx)).id), tx);

        const vehicle = await repository.createVehicle(driver.id, { vehicleType: "car", brand: "Kia", model: "Rio" }, tx);

        expect(vehicle).toMatchObject({
          driverId: driver.id,
          isActive: true,
          color: null,
          plateNumber: null,
          manufactureYear: null,
          insuranceExpiryDate: null,
        });
      });
    });

    it("throws PlateNumberInUseError when the plate number is taken", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const first = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const second = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const taken = await repository.createVehicle(first.id, newVehicle(), tx);

        const error = await rejectionOf(
          repository.createVehicle(second.id, newVehicle({ plateNumber: taken.plateNumber }), tx),
        );

        expect(error).toBeInstanceOf(PlateNumberInUseError);
      });
    });
  });

  describe("updateProfile", () => {
    it("writes only the given columns and moves updatedAt forward", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const city = await createCity(tx);
        const other = await createCity(tx);
        const before = await repository.createDriver(newDriver(user.id, city.id), tx);
        await tx.orm.public.Driver.where({ id: before.id }).update({
          updatedAt: "2020-01-01 00:00:00" as TimestampString<6>,
        });

        await repository.updateProfile(user.id, { firstName: "Ali", workingCityId: other.id }, tx);

        const after = await tx.orm.public.Driver.where({ id: before.id }).first();
        expect(after).toMatchObject({
          firstName: "Ali",
          lastName: before.lastName,
          licenseNumber: before.licenseNumber,
          workingCityId: other.id,
        });
        expect(after?.updatedAt.startsWith("2020")).toBe(false);
      });
    });

    it("changes only the caller's driver row", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const caller = await createUser(tx);
        const otherUser = await createUser(tx);
        await repository.createDriver(newDriver(caller.id, city.id), tx);
        const untouched = await repository.createDriver(newDriver(otherUser.id, city.id), tx);

        await repository.updateProfile(caller.id, { lastName: "Changed" }, tx);

        const other = await tx.orm.public.Driver.where({ id: untouched.id }).first();
        expect(other?.lastName).toBe("Hassan");
      });
    });

    it("throws LicenseNumberInUseError when the new licence number is taken", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const taken = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const caller = await createUser(tx);
        await repository.createDriver(newDriver(caller.id, city.id), tx);

        const error = await rejectionOf(
          repository.updateProfile(caller.id, { licenseNumber: taken.licenseNumber }, tx),
        );

        expect(error).toBeInstanceOf(LicenseNumberInUseError);
      });
    });
  });

  describe("findByUserId", () => {
    it("returns the driver with the user's email and phone and the working city", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const city = await createCity(tx);
        const driver = await repository.createDriver(newDriver(user.id, city.id), tx);

        const found = await repository.findByUserId(user.id, tx);

        expect(found?.id).toBe(driver.id);
        expect(found?.user).toStrictEqual({ email: user.email, phoneNumber: user.phoneNumber });
        expect(found?.workingCity).toStrictEqual({ id: city.id, name: city.name, country: "Egypt" });
      });
    });

    it("returns null for a user with no driver profile", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);

        expect(await repository.findByUserId(user.id, tx)).toBeNull();
      });
    });

    it("returns null when the driver's user is soft-deleted", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        await repository.createDriver(newDriver(user.id, (await createCity(tx)).id), tx);
        await tx.orm.identity.User.where({ id: user.id }).update({
          deletedAt: new Date().toISOString() as TimestampString<6>,
        });

        expect(await repository.findByUserId(user.id, tx)).toBeNull();
      });
    });
  });

  describe("findActiveVehicle", () => {
    it("returns the active vehicle and skips the inactive ones", async () => {
      await withRollback(async (tx) => {
        const driver = await repository.createDriver(newDriver((await createUser(tx)).id, (await createCity(tx)).id), tx);
        const old = await repository.createVehicle(driver.id, newVehicle(), tx);
        await tx.orm.public.DriverVehicle.where({ id: old.id }).update({ isActive: false });
        const current = await repository.createVehicle(driver.id, newVehicle(), tx);

        const found = await repository.findActiveVehicle(driver.id, tx);

        expect(found?.id).toBe(current.id);
      });
    });

    it("returns null when the driver has no active vehicle", async () => {
      await withRollback(async (tx) => {
        const driver = await repository.createDriver(newDriver((await createUser(tx)).id, (await createCity(tx)).id), tx);

        expect(await repository.findActiveVehicle(driver.id, tx)).toBeNull();
      });
    });
  });

  describe("findSummaryForAdmin", () => {
    it("returns the driver with the user's contact and account status and the working city", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const city = await createCity(tx);
        const driver = await repository.createDriver(newDriver(user.id, city.id), tx);

        const found = await repository.findSummaryForAdmin(driver.id, tx);

        expect(found?.id).toBe(driver.id);
        expect(found?.user).toStrictEqual({ email: user.email, phoneNumber: user.phoneNumber, accountStatus: "active" });
        expect(found?.workingCity).toStrictEqual({ id: city.id, name: city.name, country: "Egypt" });
      });
    });

    it("returns null when the driver's user is soft-deleted, or the id is unknown", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const driver = await repository.createDriver(newDriver(user.id, (await createCity(tx)).id), tx);
        await tx.orm.identity.User.where({ id: user.id }).update({ deletedAt: new Date().toISOString() as TimestampString<6> });

        expect(await repository.findSummaryForAdmin(driver.id, tx)).toBeNull();
        expect(await repository.findSummaryForAdmin(randomUUID(), tx)).toBeNull();
      });
    });
  });

  describe("setStatus", () => {
    it("changes only that driver's status and moves updatedAt", async () => {
      await withRollback(async (tx) => {
        const city = await createCity(tx);
        const driver = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        const other = await repository.createDriver(newDriver((await createUser(tx)).id, city.id), tx);
        await tx.orm.public.Driver.where({ id: driver.id }).update({ updatedAt: "2026-01-01 00:00:00" as TimestampString<6> });

        await repository.setStatus(driver.id, { status: "active" }, tx);

        const changed = await tx.orm.public.Driver.where({ id: driver.id }).first();
        const untouched = await tx.orm.public.Driver.where({ id: other.id }).first();
        expect(changed?.status).toBe("active");
        expect(changed?.availabilityStatus).toBe("offline");
        expect(changed?.updatedAt).not.toBe("2026-01-01 00:00:00");
        expect(untouched?.status).toBe("pending");
      });
    });
  });
});
