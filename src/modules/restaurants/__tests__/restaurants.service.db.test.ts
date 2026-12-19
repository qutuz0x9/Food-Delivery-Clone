import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { PhoneNumberInUseError } from "../../auth/auth.errors.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import type { AuditService } from "../../audit/index.js";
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

const setup = () => {
  const restaurantsRepository = new RestaurantsRepository(db);
  const service = new RestaurantsService(
    db,
    restaurantsRepository,
    new CitiesService(db, new CitiesRepository(db), {} as AuditService),
    new AccountsService(db, new AuthRepository(db), hasher),
  );
  return { service, restaurantsRepository };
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
