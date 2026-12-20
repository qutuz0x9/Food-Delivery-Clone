import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import { RestaurantOperatingHoursRepository } from "../restaurant-operating-hours.repository.js";
import { RestaurantOperatingHoursService } from "../restaurant-operating-hours.service.js";
import { RestaurantsRepository } from "../restaurants.repository.js";
import type { OperatingHourInput } from "../restaurants.types.js";

const createdUserIds: string[] = [];
const createdCityIds: string[] = [];

const createRestaurantWithBranch = async (): Promise<{ userId: string; branchId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `restaurant-${id}@example.com`,
    normalizedEmail: `restaurant-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  createdUserIds.push(user.id);
  const restaurant = await new RestaurantsRepository(db).createRestaurant({ userId: user.id, name: "Nile Grill House" });
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  const branch = await new RestaurantBranchesRepository(db).create(restaurant.id, {
    label: "Main",
    cityId: city.id,
    street: "15 Ramses St",
    latitude: 30.0561,
    longitude: 31.2394,
  });
  return { userId: user.id, branchId: branch.id };
};

const week = (opensAt: string): OperatingHourInput[] =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, opensAt, closesAt: "23:00", isClosed: false }));

const setup = () => {
  const hoursRepository = new RestaurantOperatingHoursRepository(db);
  const branchesRepository = new RestaurantBranchesRepository(db);
  const service = new RestaurantOperatingHoursService(
    db,
    hoursRepository,
    branchesRepository,
    new RestaurantsRepository(db),
  );
  return { service, hoursRepository, branchesRepository };
};

const holdFirstWriterUntilSecondIsInside = (
  hoursRepository: RestaurantOperatingHoursRepository,
  branchesRepository: RestaurantBranchesRepository,
): void => {
  let markSecondInside = (): void => {};
  const secondInside = new Promise<void>((resolve) => {
    markSecondInside = resolve;
  });
  const lockOwned = branchesRepository.lockOwned.bind(branchesRepository);
  const deleteByBranch = hoursRepository.deleteByBranch.bind(hoursRepository);
  let locks = 0;
  let deletes = 0;
  vi.spyOn(branchesRepository, "lockOwned").mockImplementation(async (restaurantId, branchId, tx) => {
    locks += 1;
    if (locks === 2) markSecondInside();
    return lockOwned(restaurantId, branchId, tx);
  });
  vi.spyOn(hoursRepository, "deleteByBranch").mockImplementation(async (branchId, client) => {
    deletes += 1;
    const isFirst = deletes === 1;
    const count = await deleteByBranch(branchId, client);
    if (isFirst) await secondInside;
    else markSecondInside();
    return count;
  });
};

const hourRows = (branchId: string) =>
  db.orm.public.RestaurantOperatingHour.where({ branchId }).orderBy((hour) => hour.dayOfWeek.asc()).all();

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const userIds = createdUserIds.splice(0);
  const cityIds = createdCityIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
    const restaurant = await db.orm.public.Restaurant.where({ userId }).first();
    if (restaurant) {
      const branches = await db.orm.public.RestaurantBranch.where({ restaurantId: restaurant.id }).select("id").all();
      for (const branch of branches) {
        await db.orm.public.RestaurantOperatingHour.where({ branchId: branch.id }).deleteAndCount();
      }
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

describe("RestaurantOperatingHoursService (database)", () => {
  it("replaces the week with new rows and lists it", async () => {
    const { service } = setup();
    const { userId, branchId } = await createRestaurantWithBranch();
    const first = await service.replaceWeek(userId, branchId, { operatingHours: week("09:00") });

    const second = await service.replaceWeek(userId, branchId, { operatingHours: week("10:00") });

    expect(second.map((hour) => hour.opensAt)).toEqual(Array.from({ length: 7 }, () => "10:00"));
    expect(second.some((hour) => first.some((old) => old.id === hour.id))).toBe(false);
    expect(await service.list(userId, branchId)).toStrictEqual(second);
  });

  it("keeps the old week and its ids when inserting the new one fails", async () => {
    const { service, hoursRepository } = setup();
    const { userId, branchId } = await createRestaurantWithBranch();
    const old = await service.replaceWeek(userId, branchId, { operatingHours: week("09:00") });
    vi.spyOn(hoursRepository, "createWeek").mockRejectedValueOnce(new Error("insert failed"));

    await expect(service.replaceWeek(userId, branchId, { operatingHours: week("10:00") })).rejects.toThrow("insert failed");

    expect((await hourRows(branchId)).map((hour) => hour.id)).toEqual(old.map((hour) => hour.id));
  });

  it("runs two replacements of one branch at once one after the other, leaving one whole week", async () => {
    const { service, hoursRepository, branchesRepository } = setup();
    const { userId, branchId } = await createRestaurantWithBranch();
    holdFirstWriterUntilSecondIsInside(hoursRepository, branchesRepository);

    const results = await Promise.allSettled([
      service.replaceWeek(userId, branchId, { operatingHours: week("08:00") }),
      service.replaceWeek(userId, branchId, { operatingHours: week("11:00") }),
    ]);

    const rows = await hourRows(branchId);
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(rows).toHaveLength(7);
    expect(new Set(rows.map((hour) => hour.opensAt)).size).toBe(1);
  });

  it("answers 404 when another restaurant reads, replaces or changes a branch's hours, and changes nothing", async () => {
    const { service } = setup();
    const owner = await createRestaurantWithBranch();
    const intruder = await createRestaurantWithBranch();
    const ownerWeek = await service.replaceWeek(owner.userId, owner.branchId, { operatingHours: week("09:00") });
    const sunday = ownerWeek[0]?.id ?? "";

    const results = await Promise.allSettled([
      service.list(intruder.userId, owner.branchId),
      service.replaceWeek(intruder.userId, owner.branchId, { operatingHours: week("10:00") }),
      service.updateOne(intruder.userId, owner.branchId, sunday, { isClosed: true }),
    ]);
    const throughOwnBranch = service.updateOne(intruder.userId, intruder.branchId, sunday, { isClosed: true });

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "BRANCH_NOT_FOUND" } });
    }
    await expect(throughOwnBranch).rejects.toMatchObject({ statusCode: 404, code: "OPERATING_HOUR_NOT_FOUND" });
    expect(await service.list(owner.userId, owner.branchId)).toStrictEqual(ownerWeek);
  });

  it("closes a day keeping its times, then reopens it with the same hours", async () => {
    const { service } = setup();
    const { userId, branchId } = await createRestaurantWithBranch();
    const [sunday] = await service.replaceWeek(userId, branchId, { operatingHours: week("09:00") });
    const id = sunday?.id ?? "";

    const closed = await service.updateOne(userId, branchId, id, { isClosed: true });
    const reopened = await service.updateOne(userId, branchId, id, { isClosed: false });

    expect(closed).toStrictEqual({ id, dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00", isClosed: true });
    expect(reopened).toStrictEqual({ id, dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00", isClosed: false });
  });

  it("refuses with 400 a change that leaves an open day without a time, and keeps the day", async () => {
    const { service } = setup();
    const { userId, branchId } = await createRestaurantWithBranch();
    const [sunday] = await service.replaceWeek(userId, branchId, { operatingHours: week("09:00") });

    await expect(service.updateOne(userId, branchId, sunday?.id ?? "", { closesAt: null })).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });

    expect((await service.list(userId, branchId))[0]).toStrictEqual(sunday);
  });
});
