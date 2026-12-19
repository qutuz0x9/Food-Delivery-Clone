import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import type { AuditService } from "../../audit/index.js";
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

const createDriver = async (): Promise<{ userId: string; phoneNumber: string; refreshTokenId: string }> => {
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
  await new DriversRepository(db).createDriver({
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
  return { userId: user.id, phoneNumber: user.phoneNumber, refreshTokenId };
};

const setup = () => {
  const driversRepository = new DriversRepository(db);
  const service = new DriversService(
    db,
    driversRepository,
    new CitiesService(db, new CitiesRepository(db), {} as AuditService),
    new AccountsService(db, new AuthRepository(db), hasher),
  );
  return { service, driversRepository };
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
