import { randomUUID } from "node:crypto";
import type { TimestampString } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { EmailAlreadyExistsError, PhoneNumberInUseError } from "../../auth/auth.errors.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import { AdminsRepository } from "../admins.repository.js";
import { AdminsService } from "../admins.service.js";

const PASSWORD = "StrongPassword123!";
const hasher = new PasswordHasher();
const createdUserIds: string[] = [];
let passwordHash = "";

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);
const now = (): TimestampString<6> => new Date().toISOString() as TimestampString<6>;

const createAdmin = async (): Promise<{ userId: string; email: string; phoneNumber: string; refreshTokenId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `admin-${id}@example.com`,
    normalizedEmail: `admin-${id}@example.com`,
    passwordHash,
    phoneNumber: `+2010${uniqueDigits(8)}`,
    emailVerifiedAt: now(),
    phoneVerifiedAt: now(),
  });
  createdUserIds.push(user.id);
  await db.orm.public.Admin.create({ id: randomUUID(), userId: user.id, firstName: "Nour", lastName: "Adel" });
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
  return { userId: user.id, email: user.email, phoneNumber: user.phoneNumber, refreshTokenId };
};

const setup = () => {
  const adminsRepository = new AdminsRepository(db);
  const service = new AdminsService(db, adminsRepository, new AccountsService(db, new AuthRepository(db), hasher));
  return { service, adminsRepository };
};

const rowsOf = async (userId: string, refreshTokenId: string) => ({
  user: await db.orm.identity.User.where({ id: userId }).first(),
  admin: await db.orm.public.Admin.where({ userId }).first(),
  token: await db.orm.identity.RefreshToken.where({ id: refreshTokenId }).first(),
});

beforeAll(async () => {
  assertTestDatabase();
  passwordHash = await hasher.hash(PASSWORD);
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  vi.restoreAllMocks();
  if (keepTestData) return;
  for (const userId of userIds) {
    await db.orm.identity.RefreshToken.where({ userId }).deleteAndCount();
    await db.orm.identity.UserToken.where({ userId }).deleteAndCount();
    await db.orm.public.Admin.where({ userId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("AdminsService (database)", () => {
  describe("updateProfile", () => {
    it("changes the email and the profile together, clears emailVerifiedAt and revokes every session", async () => {
      const { service } = setup();
      const admin = await createAdmin();
      const newEmail = `New-${randomUUID()}@Example.com`;

      const result = await service.updateProfile(admin.userId, {
        email: newEmail,
        firstName: "Noura",
        currentPassword: PASSWORD,
      });

      const rows = await rowsOf(admin.userId, admin.refreshTokenId);
      expect(result).toMatchObject({ email: newEmail, firstName: "Noura" });
      expect(result.updatedAt).not.toBeNull();
      expect(rows.user?.normalizedEmail).toBe(newEmail.toLowerCase());
      expect(rows.user?.emailVerifiedAt).toBeNull();
      expect(rows.user?.phoneVerifiedAt).not.toBeNull();
      expect(rows.token?.revokedReason).toBe("contact_changed");
    });

    it("rolls back the phone change and keeps the session when the admin write fails", async () => {
      const { service, adminsRepository } = setup();
      const admin = await createAdmin();
      vi.spyOn(adminsRepository, "updateProfile").mockRejectedValueOnce(new Error("admin write failed"));

      await expect(
        service.updateProfile(admin.userId, {
          phoneNumber: `+2013${uniqueDigits(8)}`,
          lastName: "Ibrahim",
          currentPassword: PASSWORD,
        }),
      ).rejects.toThrow("admin write failed");

      const rows = await rowsOf(admin.userId, admin.refreshTokenId);
      expect(rows.user?.phoneNumber).toBe(admin.phoneNumber);
      expect(rows.user?.phoneVerifiedAt).not.toBeNull();
      expect(rows.admin?.lastName).toBe("Adel");
      expect(rows.token?.revokedAt).toBeNull();
    });

    it("answers 409 for a phone another user has, and changes nothing", async () => {
      const { service } = setup();
      const admin = await createAdmin();
      const other = await createAdmin();

      await expect(
        service.updateProfile(admin.userId, {
          phoneNumber: other.phoneNumber,
          firstName: "Noura",
          currentPassword: PASSWORD,
        }),
      ).rejects.toBeInstanceOf(PhoneNumberInUseError);

      const rows = await rowsOf(admin.userId, admin.refreshTokenId);
      expect(rows.user?.phoneNumber).toBe(admin.phoneNumber);
      expect(rows.admin?.firstName).toBe("Nour");
      expect(rows.token?.revokedAt).toBeNull();
    });

    it("answers 409 for an email another user has in another case", async () => {
      const { service } = setup();
      const admin = await createAdmin();
      const other = await createAdmin();

      await expect(
        service.updateProfile(admin.userId, { email: other.email.toUpperCase(), currentPassword: PASSWORD }),
      ).rejects.toBeInstanceOf(EmailAlreadyExistsError);

      const rows = await rowsOf(admin.userId, admin.refreshTokenId);
      expect(rows.user?.email).toBe(admin.email);
    });
  });
});
