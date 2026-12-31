import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import { AuditRepository } from "../../audit/audit.repository.js";
import { AuditService } from "../../audit/audit.service.js";
import { CitiesRepository } from "../../cities/cities.repository.js";
import { CitiesService } from "../../cities/cities.service.js";
import { DriversRepository } from "../drivers.repository.js";
import { DriversService } from "../drivers.service.js";

const PASSWORD = "StrongPassword123!";
const hasher = new PasswordHasher();
const createdUserIds: string[] = [];
const createdCityIds: string[] = [];
let passwordHash = "";

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createDriver = async (): Promise<{ userId: string; driverId: string; phoneNumber: string; refreshTokenId: string }> => {
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash,
    phoneNumber: `+2011${uniqueDigits(8)}`,
    phoneVerifiedAt: new Date().toISOString() as TimestampString<6>,
  });
  createdUserIds.push(user.id);
  const driver = await new DriversRepository(db).createDriver({
    userId: user.id,
    firstName: "Omar",
    lastName: "Hassan",
    dateOfBirth: "1992-04-18",
    nationalId: uniqueDigits(14),
    licenseNumber: `LIC-${uniqueDigits(10)}`,
    licenseExpiryDate: "2027-08-30",
    workingCityId: city.id,
  });
  const refreshTokenId = randomUUID();
  await db.orm.identity.RefreshToken.create({
    id: refreshTokenId,
    userId: user.id,
    tokenHash: `hash-${randomUUID()}`,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString() as TimestampString<6>,
    revokedAt: null,
    replacedByToken: null,
    revokedReason: null,
  });
  return { userId: user.id, driverId: driver.id, phoneNumber: user.phoneNumber, refreshTokenId };
};

const setup = () => {
  const driversRepository = new DriversRepository(db);
  const accountsService = new AccountsService(db, new AuthRepository(db), hasher);
  const auditRepository = new AuditRepository(db);
  const auditService = new AuditService(auditRepository, accountsService);
  const service = new DriversService(
    db,
    driversRepository,
    new CitiesService(db, new CitiesRepository(db), auditService),
    accountsService,
    auditService,
  );
  return { service, driversRepository, auditRepository };
};

beforeAll(async () => {
  assertTestDatabase();
  passwordHash = await hasher.hash(PASSWORD);
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  const cityIds = createdCityIds.splice(0);
  vi.restoreAllMocks();
  if (keepTestData) return;
  for (const userId of userIds) {
    const driver = await db.orm.public.Driver.where({ userId }).first();
    if (driver) await db.orm.identity.AuditLog.where({ entityId: driver.id }).deleteAndCount();
    await db.orm.identity.AuditLog.where({ userId }).deleteAndCount();
    await db.orm.identity.RefreshToken.where({ userId }).deleteAndCount();
    await db.orm.identity.UserToken.where({ userId }).deleteAndCount();
    await db.orm.public.Driver.where({ userId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
  for (const id of cityIds) await db.orm.public.City.where({ id }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("DriversService (database)", () => {
  describe("updateProfile", () => {
    it("changes the phone, clears phoneVerifiedAt and revokes every session", async () => {
      const { service } = setup();
      const driver = await createDriver();
      const newPhone = `+2012${uniqueDigits(8)}`;

      const result = await service.updateProfile(driver.userId, { phoneNumber: newPhone, currentPassword: PASSWORD });

      const user = await db.orm.identity.User.where({ id: driver.userId }).first();
      const token = await db.orm.identity.RefreshToken.where({ id: driver.refreshTokenId }).first();
      expect(result.phoneNumber).toBe(newPhone);
      expect(user?.phoneVerifiedAt).toBeNull();
      expect(token?.revokedReason).toBe("contact_changed");
    });

    it("rolls back the phone change and keeps the sessions when the driver write fails", async () => {
      const { service, driversRepository } = setup();
      const driver = await createDriver();
      vi.spyOn(driversRepository, "updateProfile").mockRejectedValueOnce(new Error("driver write failed"));

      await expect(
        service.updateProfile(driver.userId, {
          phoneNumber: `+2012${uniqueDigits(8)}`,
          firstName: "Ali",
          currentPassword: PASSWORD,
        }),
      ).rejects.toThrow("driver write failed");

      const user = await db.orm.identity.User.where({ id: driver.userId }).first();
      const token = await db.orm.identity.RefreshToken.where({ id: driver.refreshTokenId }).first();
      expect(user?.phoneNumber).toBe(driver.phoneNumber);
      expect(user?.phoneVerifiedAt).not.toBeNull();
      expect(token?.revokedAt).toBeNull();
    });
  });
});

const createActor = async (): Promise<{ userId: string; ipAddress: string; userAgent: string; requestId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `admin-${id}@example.com`,
    normalizedEmail: `admin-${id}@example.com`,
    passwordHash,
    phoneNumber: `+2010${uniqueDigits(8)}`,
  });
  createdUserIds.push(user.id);
  return { userId: user.id, ipAddress: "203.0.113.7", userAgent: "unknown", requestId: randomUUID() };
};

const driverRow = (driverId: string) => db.orm.public.Driver.where({ id: driverId }).first();

const auditRowsFor = (driverId: string) => db.orm.identity.AuditLog.where({ entityId: driverId }).all();

describe("DriversService status (database)", () => {
  describe("setStatus", () => {
    it("activates a pending driver and commits one audit row, leaving account and availability alone", async () => {
      const { service } = setup();
      const actor = await createActor();
      const { userId, driverId } = await createDriver();

      const result = await service.setStatus(driverId, "active", actor);

      const user = await db.orm.identity.User.where({ id: userId }).first();
      const row = await driverRow(driverId);
      const rows = await auditRowsFor(driverId);
      expect(result.status).toBe("active");
      expect(row?.status).toBe("active");
      expect(row?.availabilityStatus).toBe("offline");
      expect(user?.accountStatus).toBe("active");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: actor.userId,
        action: "driver.status.update",
        entityName: "drivers",
        oldValue: { status: "pending" },
        newValue: { status: "active" },
        requestId: actor.requestId,
      });
    });

    it.each([
      ["available", "offline"],
      ["busy", "busy"],
    ] as const)("turns an active driver who is %s into inactive and %s", async (before, after) => {
      const { service } = setup();
      const actor = await createActor();
      const { driverId } = await createDriver();
      await db.orm.public.Driver.where({ id: driverId }).updateAndCount({ status: "active", availabilityStatus: before });

      const result = await service.setStatus(driverId, "inactive", actor);

      expect(result).toMatchObject({ status: "inactive", availabilityStatus: after });
      expect(await driverRow(driverId)).toMatchObject({ status: "inactive", availabilityStatus: after });
    });

    it("rolls the status back when the audit insert fails", async () => {
      const { service, auditRepository } = setup();
      const actor = await createActor();
      const { driverId } = await createDriver();
      vi.spyOn(auditRepository, "create").mockRejectedValueOnce(new Error("audit write failed"));

      await expect(service.setStatus(driverId, "inactive", actor)).rejects.toThrow("audit write failed");

      expect((await driverRow(driverId))?.status).toBe("pending");
      expect(await auditRowsFor(driverId)).toHaveLength(0);
    });

    it("answers 409 for the second of two identical changes sent at once, with one audit row", async () => {
      const { service } = setup();
      const actor = await createActor();
      const { driverId } = await createDriver();

      const results = await Promise.allSettled([
        service.setStatus(driverId, "active", actor),
        service.setStatus(driverId, "active", actor),
      ]);

      const rejected = results.filter((result) => result.status === "rejected");
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "DRIVER_STATUS_UNCHANGED" });
      expect(await auditRowsFor(driverId)).toHaveLength(1);
    });

    it("records the status each change really replaced when two different changes are sent at once", async () => {
      const { service } = setup();
      const actor = await createActor();
      const { driverId } = await createDriver();

      const results = await Promise.allSettled([
        service.setStatus(driverId, "active", actor),
        service.setStatus(driverId, "inactive", actor),
      ]);

      const rows = await auditRowsFor(driverId);
      const first = rows.find((row) => (row.oldValue as { status: string }).status === "pending");
      const second = rows.find((row) => row !== first);
      expect(results.every((result) => result.status === "fulfilled")).toBe(true);
      expect(rows).toHaveLength(2);
      expect(second?.oldValue).toStrictEqual(first?.newValue);
      expect((await driverRow(driverId))?.status).toBe((second?.newValue as { status: string } | undefined)?.status);
    });
  });
});
