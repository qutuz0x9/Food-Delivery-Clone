import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import type { FileStorage } from "../../../common/storage/file-storage.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { PhoneNumberInUseError } from "../../auth/auth.errors.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import { AuditRepository } from "../../audit/audit.repository.js";
import { AuditService } from "../../audit/audit.service.js";
import { CitiesRepository } from "../../cities/cities.repository.js";
import { CitiesService } from "../../cities/cities.service.js";
import { RestaurantsRepository } from "../restaurants.repository.js";
import { RestaurantsService } from "../restaurants.service.js";

const PASSWORD = "StrongPassword123!";
const hasher = new PasswordHasher();
const createdUserIds: string[] = [];
const createdCityIds: string[] = [];
let passwordHash = "";

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createRestaurant = async (): Promise<{ userId: string; phoneNumber: string; refreshTokenId: string }> => {
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `restaurant-${id}@example.com`,
    normalizedEmail: `restaurant-${id}@example.com`,
    passwordHash,
    phoneNumber: `+2012${uniqueDigits(8)}`,
    phoneVerifiedAt: new Date().toISOString() as TimestampString<6>,
  });
  createdUserIds.push(user.id);
  const repository = new RestaurantsRepository(db);
  const restaurant = await repository.createRestaurant({ userId: user.id, name: "Nile Grill House" });
  await repository.createBranch(restaurant.id, {
    label: "Ramses Branch",
    cityId: city.id,
    street: "15 Ramses St",
    latitude: 30.0561,
    longitude: 31.2394,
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

class MemoryStorage implements FileStorage {
  readonly keys = new Set<string>();

  async put(key: string): Promise<void> {
    this.keys.add(key);
  }

  async delete(key: string): Promise<void> {
    this.keys.delete(key);
  }
}

const setup = () => {
  const files = new MemoryStorage();
  const restaurantsRepository = new RestaurantsRepository(db);
  const accountsService = new AccountsService(db, new AuthRepository(db), hasher);
  const auditRepository = new AuditRepository(db);
  const service = new RestaurantsService(
    db,
    restaurantsRepository,
    new CitiesService(db, new CitiesRepository(db), {} as AuditService),
    accountsService,
    new AuditService(auditRepository, accountsService),
    files,
  );
  return { files, service, restaurantsRepository, auditRepository };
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
    await db.orm.identity.AuditLog.where({ userId }).deleteAndCount();
    await db.orm.identity.RefreshToken.where({ userId }).deleteAndCount();
    await db.orm.identity.UserToken.where({ userId }).deleteAndCount();
    const restaurant = await db.orm.public.Restaurant.where({ userId }).first();
    if (restaurant) {
      await db.orm.public.RestaurantBranch.where({ restaurantId: restaurant.id }).deleteAndCount();
      await db.orm.public.Restaurant.where({ id: restaurant.id }).deleteAndCount();
    }
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
  for (const id of cityIds) await db.orm.public.City.where({ id }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("RestaurantsService (database)", () => {
  describe("replaceLogo", () => {
    const image = { body: Buffer.from("image bytes"), contentType: "image/png", extension: "png" };
    const logoOf = async (userId: string) => (await db.orm.public.Restaurant.where({ userId }).first())?.logoUrl;

    it("keeps the old key and the old file when the row write fails", async () => {
      const { files, service, restaurantsRepository } = setup();
      const { userId } = await createRestaurant();
      await service.replaceLogo(userId, image);
      const before = await logoOf(userId);
      const updateLogo = restaurantsRepository.updateLogo.bind(restaurantsRepository);
      vi.spyOn(restaurantsRepository, "updateLogo").mockImplementationOnce(async (id, key, client) => {
        await updateLogo(id, key, client);
        throw new Error("connection lost");
      });

      await expect(service.replaceLogo(userId, image)).rejects.toThrow("connection lost");

      expect(await logoOf(userId)).toBe(before);
      expect([...files.keys]).toStrictEqual([before]);
    });

    it("leaves only the file the row points at when several uploads run at once", async () => {
      const { files, service } = setup();
      const { userId } = await createRestaurant();
      await service.replaceLogo(userId, image);

      const results = await Promise.allSettled(Array.from({ length: 5 }, () => service.replaceLogo(userId, image)));

      expect(results.map((result) => result.status)).toStrictEqual(Array(5).fill("fulfilled"));
      expect([...files.keys]).toStrictEqual([await logoOf(userId)]);
    });
  });

  describe("updateProfile", () => {
    it("changes the phone and the profile together, clears phoneVerifiedAt and revokes every session", async () => {
      const { service } = setup();
      const restaurant = await createRestaurant();
      const newPhone = `+2013${uniqueDigits(8)}`;

      const result = await service.updateProfile(restaurant.userId, {
        phoneNumber: newPhone,
        minimumOrderAmount: 120.5,
        currentPassword: PASSWORD,
      });

      const user = await db.orm.identity.User.where({ id: restaurant.userId }).first();
      const token = await db.orm.identity.RefreshToken.where({ id: restaurant.refreshTokenId }).first();
      expect(result.phoneNumber).toBe(newPhone);
      expect(result.minimumOrderAmount).toBe(120.5);
      expect(user?.phoneVerifiedAt).toBeNull();
      expect(token?.revokedReason).toBe("contact_changed");
    });

    it("rolls back the phone change and keeps the sessions when the restaurant write fails", async () => {
      const { service, restaurantsRepository } = setup();
      const restaurant = await createRestaurant();
      vi.spyOn(restaurantsRepository, "updateProfile").mockRejectedValueOnce(new Error("restaurant write failed"));

      await expect(
        service.updateProfile(restaurant.userId, {
          phoneNumber: `+2013${uniqueDigits(8)}`,
          name: "New Name",
          currentPassword: PASSWORD,
        }),
      ).rejects.toThrow("restaurant write failed");

      const user = await db.orm.identity.User.where({ id: restaurant.userId }).first();
      const token = await db.orm.identity.RefreshToken.where({ id: restaurant.refreshTokenId }).first();
      expect(user?.phoneNumber).toBe(restaurant.phoneNumber);
      expect(user?.phoneVerifiedAt).not.toBeNull();
      expect(token?.revokedAt).toBeNull();
    });

    it("answers 409 for a phone another user has, and changes nothing", async () => {
      const { service } = setup();
      const restaurant = await createRestaurant();
      const other = await createRestaurant();

      await expect(
        service.updateProfile(restaurant.userId, {
          phoneNumber: other.phoneNumber,
          name: "New Name",
          currentPassword: PASSWORD,
        }),
      ).rejects.toBeInstanceOf(PhoneNumberInUseError);

      const row = await db.orm.public.Restaurant.where({ userId: restaurant.userId }).first();
      expect(row?.name).toBe("Nile Grill House");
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
  return { userId: user.id, ipAddress: "203.0.113.7", userAgent: "unknown", requestId: "req-1" };
};

const restaurantIdOf = async (userId: string): Promise<string> =>
  (await db.orm.public.Restaurant.where({ userId }).first())?.id ?? "";

const auditRowsFor = (restaurantId: string) => db.orm.identity.AuditLog.where({ entityId: restaurantId }).all();

describe("RestaurantsService registration decision (database)", () => {
  describe("decideRegistration", () => {
    it("approves a pending restaurant and commits one audit row with the old and new status", async () => {
      const { service } = setup();
      const actor = await createActor();
      const restaurantId = await restaurantIdOf((await createRestaurant()).userId);

      const result = await service.decideRegistration(restaurantId, "approve", actor);

      const rows = await auditRowsFor(restaurantId);
      expect(result.status).toBe("approved");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: actor.userId,
        action: "restaurant.approve",
        entityName: "restaurants",
        oldValue: { status: "pending" },
        newValue: { status: "approved" },
      });
    });

    it("rolls the status back when the audit insert fails", async () => {
      const { service, auditRepository } = setup();
      const actor = await createActor();
      const restaurantId = await restaurantIdOf((await createRestaurant()).userId);
      vi.spyOn(auditRepository, "create").mockRejectedValueOnce(new Error("audit write failed"));

      await expect(service.decideRegistration(restaurantId, "reject", actor)).rejects.toThrow("audit write failed");

      expect((await db.orm.public.Restaurant.where({ id: restaurantId }).first())?.status).toBe("pending");
      expect(await auditRowsFor(restaurantId)).toHaveLength(0);
    });

    it("lets exactly one of an approve and a reject sent at the same moment win, with one audit row", async () => {
      const { service } = setup();
      const actor = await createActor();
      const restaurantId = await restaurantIdOf((await createRestaurant()).userId);

      const results = await Promise.allSettled([
        service.decideRegistration(restaurantId, "approve", actor),
        service.decideRegistration(restaurantId, "reject", actor),
      ]);

      const fulfilled = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "RESTAURANT_NOT_PENDING" });
      const winner = fulfilled[0]?.value.status;
      expect((await db.orm.public.Restaurant.where({ id: restaurantId }).first())?.status).toBe(winner);
      const rows = await auditRowsFor(restaurantId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.newValue).toStrictEqual({ status: winner });
    });

    it("answers 409 when the same decision is sent twice at once, with one audit row", async () => {
      const { service } = setup();
      const actor = await createActor();
      const restaurantId = await restaurantIdOf((await createRestaurant()).userId);

      const results = await Promise.allSettled([
        service.decideRegistration(restaurantId, "approve", actor),
        service.decideRegistration(restaurantId, "approve", actor),
      ]);

      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(await auditRowsFor(restaurantId)).toHaveLength(1);
    });
  });
});
