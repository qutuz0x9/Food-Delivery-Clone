import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { RestaurantBranchesRepository } from "../restaurant-branches.repository.js";
import { RestaurantCuisinesRepository } from "../restaurant-cuisines.repository.js";
import { RestaurantCuisinesService } from "../restaurant-cuisines.service.js";
import { RestaurantsRepository } from "../restaurants.repository.js";

const createdUserIds: string[] = [];
const createdCityIds: string[] = [];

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

const makePublic = async (restaurantId: string): Promise<void> => {
  await db.orm.public.Restaurant.where({ id: restaurantId }).update({ status: "approved" });
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  await new RestaurantBranchesRepository(db).create(restaurantId, {
    label: "Main",
    cityId: city.id,
    street: "15 Ramses St",
    latitude: 30.0561,
    longitude: 31.2394,
  });
};

const setup = () => new RestaurantCuisinesService(new RestaurantCuisinesRepository(db), new RestaurantsRepository(db));

const cuisineRows = (restaurantId: string) => db.orm.public.RestaurantCategory.where({ restaurantId }).all();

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
      await db.orm.public.RestaurantCategory.where({ restaurantId: restaurant.id }).deleteAndCount();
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

describe("RestaurantCuisinesService (database)", () => {
  it("saves one tag and answers 409 for the other when two creates use one name at once", async () => {
    const service = setup();
    const { userId, restaurantId } = await createRestaurant();

    const results = await Promise.allSettled([
      service.createOne(userId, { name: "Grills" }),
      service.createOne(userId, { name: "Grills" }),
    ]);

    const rejected = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "CUISINE_ALREADY_EXISTS" });
    expect(await cuisineRows(restaurantId)).toHaveLength(1);
  });

  it("answers 404 when another restaurant updates or deletes a tag, and changes nothing", async () => {
    const service = setup();
    const owner = await createRestaurant();
    const intruder = await createRestaurant();
    const cuisine = await service.createOne(owner.userId, { name: "Grills" });

    const results = await Promise.allSettled([
      service.updateOne(intruder.userId, cuisine.id, { name: "Hijacked", isActive: false }),
      service.deleteOne(intruder.userId, cuisine.id),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "CUISINE_NOT_FOUND" } });
    }
    expect(await service.list(owner.userId)).toStrictEqual([cuisine]);
    expect(await service.list(intruder.userId)).toEqual([]);
  });

  it("removes a hidden tag from the public cuisine list, and shows it again when it's shown", async () => {
    const service = setup();
    const restaurants = new RestaurantsRepository(db);
    const { userId, restaurantId } = await createRestaurant();
    await makePublic(restaurantId);
    const name = `Cuisine ${randomUUID()}`;
    const cuisine = await service.createOne(userId, { name });

    const visible = await restaurants.findPublicCuisineNames();
    await service.updateOne(userId, cuisine.id, { isActive: false });
    const hidden = await restaurants.findPublicCuisineNames();
    await service.updateOne(userId, cuisine.id, { isActive: true });
    const shownAgain = await restaurants.findPublicCuisineNames();

    expect(visible).toContain(name);
    expect(hidden).not.toContain(name);
    expect(shownAgain).toContain(name);
  });

  it("deletes a tag so it's gone from the list and its name can be used again", async () => {
    const service = setup();
    const { userId } = await createRestaurant();
    const cuisine = await service.createOne(userId, { name: "Grills" });

    await service.deleteOne(userId, cuisine.id);
    const again = await service.createOne(userId, { name: "Grills" });

    expect((await service.list(userId)).map((tag) => tag.id)).toEqual([again.id]);
  });
});
