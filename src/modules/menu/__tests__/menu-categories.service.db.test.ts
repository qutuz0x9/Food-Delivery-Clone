import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { FileStorage } from "../../../common/storage/file-storage.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import type { AuditService } from "../../audit/index.js";
import type { AccountsService } from "../../auth/index.js";
import type { CitiesService } from "../../cities/index.js";
import { RestaurantsRepository } from "../../restaurants/restaurants.repository.js";
import { RestaurantsService } from "../../restaurants/restaurants.service.js";
import { MenuCategoriesRepository } from "../menu-categories.repository.js";
import { MenuCategoriesService } from "../menu-categories.service.js";

const createdUserIds: string[] = [];

const createRestaurant = async (): Promise<{ userId: string; restaurantId: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `restaurant-${id}@example.com`,
    normalizedEmail: `restaurant-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  createdUserIds.push(user.id);
  const restaurant = await db.orm.public.Restaurant.create({
    id: randomUUID(),
    userId: user.id,
    name: "Nile Grill House" as Varchar<150>,
  });
  return { userId: user.id, restaurantId: restaurant.id };
};

const insertItem = (restaurantId: string, categoryId: string) =>
  db.orm.public.MenuItem.create({
    id: randomUUID(),
    restaurantId,
    categoryId,
    name: `Item ${randomUUID()}` as Varchar<150>,
    basePrice: "50.00" as never,
  });

const setup = () =>
  new MenuCategoriesService(
    new MenuCategoriesRepository(db),
    new RestaurantsService(
      db,
      new RestaurantsRepository(db),
      {} as CitiesService,
      {} as AccountsService,
      {} as AuditService,
      {} as FileStorage,
    ),
  );

const categoryRows = (restaurantId: string) => db.orm.public.MenuCategory.where({ restaurantId }).all();

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
    const restaurant = await db.orm.public.Restaurant.where({ userId }).first();
    if (restaurant) {
      await db.orm.public.MenuItem.where({ restaurantId: restaurant.id }).deleteAndCount();
      await db.orm.public.MenuCategory.where({ restaurantId: restaurant.id }).deleteAndCount();
      await db.orm.public.Restaurant.where({ id: restaurant.id }).deleteAndCount();
    }
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("MenuCategoriesService (database)", () => {
  it("saves one section and answers 409 for the other when two creates use one name at once", async () => {
    const service = setup();
    const { userId, restaurantId } = await createRestaurant();

    const results = await Promise.allSettled([
      service.createOne(userId, { name: "Starters" }),
      service.createOne(userId, { name: "Starters" }),
    ]);

    const rejected = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "MENU_CATEGORY_NAME_ALREADY_EXISTS" });
    expect(await categoryRows(restaurantId)).toHaveLength(1);
  });

  it("lets exactly one of a delete and a new item win when they run at once, leaving no orphan item", async () => {
    const service = setup();
    const { userId, restaurantId } = await createRestaurant();
    const category = await service.createOne(userId, { name: "Starters" });

    const [deleted, inserted] = await Promise.allSettled([
      service.deleteOne(userId, category.id),
      insertItem(restaurantId, category.id),
    ]);

    const sectionLeft = (await categoryRows(restaurantId)).length;
    const items = await db.orm.public.MenuItem.where({ restaurantId }).all();
    expect([deleted.status, inserted.status].filter((status) => status === "fulfilled")).toHaveLength(1);
    expect(sectionLeft).toBe(items.length);
    if (deleted.status === "rejected") {
      expect(deleted.reason).toMatchObject({ statusCode: 409, code: "MENU_CATEGORY_HAS_ITEMS" });
    }
  });

  it("answers 404 when another restaurant gets, updates or deletes a section, and changes nothing", async () => {
    const service = setup();
    const owner = await createRestaurant();
    const intruder = await createRestaurant();
    const category = await service.createOne(owner.userId, { name: "Starters", displayOrder: 1 });

    const results = await Promise.allSettled([
      service.getOne(intruder.userId, category.id),
      service.updateOne(intruder.userId, category.id, { name: "Hijacked", isActive: false }),
      service.deleteOne(intruder.userId, category.id),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "MENU_CATEGORY_NOT_FOUND" } });
    }
    expect(await service.getOne(owner.userId, category.id)).toStrictEqual(category);
    expect(await service.list(intruder.userId)).toEqual([]);
  });

  it("answers 404 RESTAURANT_NOT_FOUND for a user whose account was deleted", async () => {
    const service = setup();
    const { userId } = await createRestaurant();
    await db.orm.identity.User.where({ id: userId }).update({ deletedAt: new Date().toISOString() as never });

    await expect(service.list(userId)).rejects.toMatchObject({ statusCode: 404, code: "RESTAURANT_NOT_FOUND" });
  });
});
