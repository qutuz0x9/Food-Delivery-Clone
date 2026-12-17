import { randomUUID } from "node:crypto";
import type { TimestampString } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { EmailAlreadyExistsError } from "../../auth/auth.errors.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import { CustomersRepository } from "../customers.repository.js";
import { CustomersService } from "../customers.service.js";

const PASSWORD = "StrongPassword123!";
const hasher = new PasswordHasher();
const createdUserIds: string[] = [];
let passwordHash = "";

const createCustomer = async (): Promise<{ userId: string; email: string; refreshTokenId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash,
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
    emailVerifiedAt: new Date().toISOString() as TimestampString<6>,
  });
  createdUserIds.push(user.id);
  await db.orm.public.Customer.create({ id: randomUUID(), userId: user.id, firstName: "John", lastName: "Doe" });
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
  return { userId: user.id, email: user.email, refreshTokenId };
};

const setup = () => {
  const customersRepository = new CustomersRepository(db);
  const service = new CustomersService(
    db,
    customersRepository,
    new AccountsService(db, new AuthRepository(db), hasher),
  );
  return { service, customersRepository };
};

beforeAll(async () => {
  assertTestDatabase();
  passwordHash = await hasher.hash(PASSWORD);
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
    await db.orm.identity.RefreshToken.where({ userId }).deleteAndCount();
    await db.orm.identity.UserToken.where({ userId }).deleteAndCount();
    await db.orm.public.Customer.where({ userId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("CustomersService (database)", () => {
  describe("updateProfile", () => {
    it("rolls back the email change and keeps the sessions when the profile write fails", async () => {
      const { service, customersRepository } = setup();
      const customer = await createCustomer();
      vi.spyOn(customersRepository, "updateProfile").mockRejectedValueOnce(new Error("profile write failed"));

      await expect(
        service.updateProfile(customer.userId, {
          email: `new-${randomUUID()}@example.com`,
          firstName: "Ann",
          currentPassword: PASSWORD,
        }),
      ).rejects.toThrow("profile write failed");

      const user = await db.orm.identity.User.where({ id: customer.userId }).first();
      const token = await db.orm.identity.RefreshToken.where({ id: customer.refreshTokenId }).first();
      expect(user?.email).toBe(customer.email);
      expect(user?.emailVerifiedAt).not.toBeNull();
      expect(token?.revokedAt).toBeNull();
    });

    it("lets only one of two customers take the same new email at the same moment", async () => {
      const { service } = setup();
      const first = await createCustomer();
      const second = await createCustomer();
      const email = `race-${randomUUID()}@example.com`;

      const results = await Promise.allSettled([
        service.updateProfile(first.userId, { email, currentPassword: PASSWORD }),
        service.updateProfile(second.userId, { email, currentPassword: PASSWORD }),
      ]);

      const rejected = results.filter((result) => result.status === "rejected");
      const owners = await db.orm.identity.User.where({ normalizedEmail: email }).all();
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(EmailAlreadyExistsError);
      expect(owners).toHaveLength(1);
    });
  });
});
