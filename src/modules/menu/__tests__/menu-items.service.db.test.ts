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
import { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuItemsService } from "../menu-items.service.js";

const createdUserIds: string[] = [];

const createUser = async (): Promise<string> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  createdUserIds.push(user.id);
  return user.id;
};

const createRestaurant = async (): Promise<{ userId: string; restaurantId: string; categoryId: string }> => {
  const userId = await createUser();
  const restaurant = await db.orm.public.Restaurant.create({ id: randomUUID(), userId, name: "Nile Grill House" as Varchar<150> });
  const category = await db.orm.public.MenuCategory.create({
    id: randomUUID(),
    restaurantId: restaurant.id,
    name: "Mains" as Varchar<100>,
  });
  return { userId, restaurantId: restaurant.id, categoryId: category.id };
};

const addImageAndOption = async (itemId: string): Promise<{ imageId: string; groupId: string; valueId: string }> => {
  const image = await db.orm.public.MenuItemImage.create({ id: randomUUID(), menuItemId: itemId, imageUrl: "https://cdn.example.com/a.jpg" });
  const group = await db.orm.public.MenuItemOptionGroup.create({ id: randomUUID(), menuItemId: itemId, name: "Size" });
  const value = await db.orm.public.MenuItemOptionValue.create({ id: randomUUID(), optionGroupId: group.id, name: "Large" });
  return { imageId: image.id, groupId: group.id, valueId: value.id };
};

const putInCart = async (restaurantId: string, itemId: string): Promise<void> => {
  const userId = await createUser();
  const customer = await db.orm.public.Customer.create({ id: randomUUID(), userId, firstName: "Mona", lastName: "Adel" });
  const cart = await db.orm.public.ShoppingCart.create({
    id: randomUUID(),
    customerId: customer.id,
    restaurantId,
    subtotal: "150.00" as never,
  });
  await db.orm.public.ShoppingCartItem.create({
    id: randomUUID(),
    shoppingCartId: cart.id,
    menuItemId: itemId,
    quantity: 1,
    unitPrice: "150.00" as never,
    totalPrice: "150.00" as never,
  });
};

const setup = () => {
  const itemsRepository = new MenuItemsRepository(db);
  const service = new MenuItemsService(
    db,
    itemsRepository,
    new MenuCategoriesRepository(db),
    new RestaurantsService(
      db,
      new RestaurantsRepository(db),
      {} as CitiesService,
      {} as AccountsService,
      {} as AuditService,
      {} as FileStorage,
    ),
    {} as FileStorage,
  );
  return { service, itemsRepository };
};

const countsOf = async (itemId: string, ids: { imageId: string; groupId: string; valueId: string }) => ({
  items: (await db.orm.public.MenuItem.where({ id: itemId }).all()).length,
  images: (await db.orm.public.MenuItemImage.where({ id: ids.imageId }).all()).length,
  groups: (await db.orm.public.MenuItemOptionGroup.where({ id: ids.groupId }).all()).length,
  values: (await db.orm.public.MenuItemOptionValue.where({ id: ids.valueId }).all()).length,
});

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
    const customer = await db.orm.public.Customer.where({ userId }).first();
    if (customer) {
      const cart = await db.orm.public.ShoppingCart.where({ customerId: customer.id }).first();
      if (cart) {
        await db.orm.public.ShoppingCartItem.where({ shoppingCartId: cart.id }).deleteAndCount();
        await db.orm.public.ShoppingCart.where({ id: cart.id }).deleteAndCount();
      }
      await db.orm.public.Customer.where({ id: customer.id }).deleteAndCount();
    }
  }
  for (const userId of userIds) {
    const restaurant = await db.orm.public.Restaurant.where({ userId }).first();
    if (restaurant) {
      const items = await db.orm.public.MenuItem.where({ restaurantId: restaurant.id }).select("id").all();
      for (const { id } of items) {
        const groups = await db.orm.public.MenuItemOptionGroup.where({ menuItemId: id }).select("id").all();
        for (const group of groups) await db.orm.public.MenuItemOptionValue.where({ optionGroupId: group.id }).deleteAndCount();
        await db.orm.public.MenuItemOptionGroup.where({ menuItemId: id }).deleteAndCount();
        await db.orm.public.MenuItemImage.where({ menuItemId: id }).deleteAndCount();
      }
      await db.orm.public.MenuItem.where({ restaurantId: restaurant.id }).deleteAndCount();
      await db.orm.public.MenuCategory.where({ restaurantId: restaurant.id }).deleteAndCount();
      await db.orm.public.Restaurant.where({ id: restaurant.id }).deleteAndCount();
    }
  }
  for (const userId of userIds) await db.orm.identity.User.where({ id: userId }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("MenuItemsService (database)", () => {
  it("deletes the item with its image, option group and option value", async () => {
    const { service } = setup();
    const { userId, categoryId } = await createRestaurant();
    const item = await service.createOne(userId, { categoryId, name: "Mixed Grill", basePrice: 150 });
    const children = await addImageAndOption(item.id);

    await service.deleteOne(userId, item.id);

    expect(await countsOf(item.id, children)).toStrictEqual({ items: 0, images: 0, groups: 0, values: 0 });
  });

  it("answers 409 for an item in a cart and keeps the item, its image, group and value", async () => {
    const { service } = setup();
    const { userId, restaurantId, categoryId } = await createRestaurant();
    const item = await service.createOne(userId, { categoryId, name: "Mixed Grill", basePrice: 150 });
    const children = await addImageAndOption(item.id);
    await putInCart(restaurantId, item.id);

    await expect(service.deleteOne(userId, item.id)).rejects.toMatchObject({ statusCode: 409, code: "MENU_ITEM_IN_USE" });

    expect(await countsOf(item.id, children)).toStrictEqual({ items: 1, images: 1, groups: 1, values: 1 });
  });

  it("saves one item and answers 409 for the other when two creates use one name at once", async () => {
    const { service } = setup();
    const { userId, restaurantId, categoryId } = await createRestaurant();

    const results = await Promise.allSettled([
      service.createOne(userId, { categoryId, name: "Mixed Grill", basePrice: 150 }),
      service.createOne(userId, { categoryId, name: "Mixed Grill", basePrice: 120 }),
    ]);

    const rejected = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "MENU_ITEM_NAME_ALREADY_EXISTS" });
    expect(await db.orm.public.MenuItem.where({ restaurantId }).all()).toHaveLength(1);
  });

  it("answers 404 when another restaurant gets, updates, deletes or sets the availability of an item, and changes nothing", async () => {
    const { service } = setup();
    const owner = await createRestaurant();
    const intruder = await createRestaurant();
    const item = await service.createOne(owner.userId, { categoryId: owner.categoryId, name: "Mixed Grill", basePrice: 150 });

    const results = await Promise.allSettled([
      service.getOne(intruder.userId, item.id),
      service.updateOne(intruder.userId, item.id, { name: "Hijacked", basePrice: 1 }),
      service.deleteOne(intruder.userId, item.id),
      service.setAvailability(intruder.userId, item.id, { isAvailable: false }),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "MENU_ITEM_NOT_FOUND" } });
    }
    expect(await service.getOne(owner.userId, item.id)).toStrictEqual(item);
  });

  it("refuses with 400 a create into another restaurant's section or a hidden one, and saves nothing", async () => {
    const { service } = setup();
    const owner = await createRestaurant();
    const intruder = await createRestaurant();
    const hidden = await db.orm.public.MenuCategory.create({
      id: randomUUID(),
      restaurantId: intruder.restaurantId,
      name: "Hidden" as Varchar<100>,
      isActive: false,
    });

    const results = await Promise.allSettled([
      service.createOne(intruder.userId, { categoryId: owner.categoryId, name: "Sneaky", basePrice: 1 }),
      service.createOne(intruder.userId, { categoryId: hidden.id, name: "Ghost", basePrice: 1 }),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 400, fields: { categoryId: expect.any(String) } } });
    }
    expect(await db.orm.public.MenuItem.where({ restaurantId: intruder.restaurantId }).all()).toHaveLength(0);
  });
});
