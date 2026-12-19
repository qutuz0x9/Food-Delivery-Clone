import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import type { AuditService } from "../../audit/index.js";
import { CitiesRepository } from "../../cities/cities.repository.js";
import { CitiesService } from "../../cities/cities.service.js";
import { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import { RestaurantBranchesService } from "../restaurant-branches.service.js";
import { RestaurantsRepository } from "../restaurants.repository.js";

const createdUserIds: string[] = [];
const createdCityIds: string[] = [];

const createCity = async (): Promise<string> => {
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  return city.id;
};

const createRestaurant = async (): Promise<{ userId: string; restaurantId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `restaurant-${id}@example.com`,
    normalizedEmail: `restaurant-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  createdUserIds.push(user.id);
  const restaurant = await new RestaurantsRepository(db).createRestaurant({ userId: user.id, name: "Nile Grill House" });
  return { userId: user.id, restaurantId: restaurant.id };
};

const branchInput = (cityId: string, label = `Branch ${randomUUID()}`) => ({
  label,
  cityId,
  street: "15 Ramses St",
  latitude: 30.0561,
  longitude: 31.2394,
});

const setup = () =>
  new RestaurantBranchesService(
    new RestaurantBranchesRepository(db),
    new RestaurantsRepository(db),
    new CitiesService(db, new CitiesRepository(db), {} as AuditService),
  );

const branchRows = (restaurantId: string) => db.orm.public.RestaurantBranch.where({ restaurantId }).all();

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  const cityIds = createdCityIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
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

describe("RestaurantBranchesService (database)", () => {
  it("creates a branch that starts closed and active, and lists it", async () => {
    const service = setup();
    const cityId = await createCity();
    const { userId } = await createRestaurant();

    const created = await service.createOne(userId, branchInput(cityId, "Ramses Branch"));

    expect(created).toMatchObject({ label: "Ramses Branch", availabilityStatus: "closed", isActive: true, updatedAt: null });
    expect((await service.list(userId)).map((branch) => branch.id)).toEqual([created.id]);
  });

  it("refuses an inactive city and saves nothing", async () => {
    const service = setup();
    const cityId = await createCity();
    await db.orm.public.City.where({ id: cityId }).update({ isActive: false });
    const { userId, restaurantId } = await createRestaurant();

    await expect(service.createOne(userId, branchInput(cityId))).rejects.toMatchObject({ statusCode: 400 });

    expect(await branchRows(restaurantId)).toHaveLength(0);
  });

  it("saves one branch and answers 409 for the other when two creates use one label at once", async () => {
    const service = setup();
    const cityId = await createCity();
    const { userId, restaurantId } = await createRestaurant();

    const results = await Promise.allSettled([
      service.createOne(userId, branchInput(cityId, "Main")),
      service.createOne(userId, branchInput(cityId, "Main")),
    ]);

    const rejected = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "BRANCH_LABEL_ALREADY_EXISTS" });
    expect(await branchRows(restaurantId)).toHaveLength(1);
  });

  it("answers 404 when another restaurant reads, updates or changes the availability of a branch, and changes nothing", async () => {
    const service = setup();
    const cityId = await createCity();
    const owner = await createRestaurant();
    const intruder = await createRestaurant();
    const branch = await service.createOne(owner.userId, branchInput(cityId, "Ramses Branch"));

    const results = await Promise.allSettled([
      service.getOne(intruder.userId, branch.id),
      service.updateOne(intruder.userId, branch.id, { label: "Hijacked", isActive: false }),
      service.setAvailability(intruder.userId, branch.id, { availabilityStatus: "open" }),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "BRANCH_NOT_FOUND" } });
    }
    expect(await service.getOne(owner.userId, branch.id)).toStrictEqual(branch);
    expect(await service.list(intruder.userId)).toEqual([]);
  });

  it("keeps a branch whose city was deactivated editable, and moves it only to an active city", async () => {
    const service = setup();
    const oldCity = await createCity();
    const inactiveCity = await createCity();
    const { userId } = await createRestaurant();
    const branch = await service.createOne(userId, branchInput(oldCity));
    await db.orm.public.City.where({ id: oldCity }).update({ isActive: false });
    await db.orm.public.City.where({ id: inactiveCity }).update({ isActive: false });

    const renamed = await service.updateOne(userId, branch.id, { label: "Renamed", cityId: oldCity });

    expect(renamed.label).toBe("Renamed");
    await expect(service.updateOne(userId, branch.id, { cityId: inactiveCity })).rejects.toMatchObject({ statusCode: 400 });
    expect((await service.getOne(userId, branch.id)).city.id).toBe(oldCity);
  });
});
