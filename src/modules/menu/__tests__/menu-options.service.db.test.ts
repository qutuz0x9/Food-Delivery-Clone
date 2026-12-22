import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FileStorage } from "../../../common/storage/file-storage.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import type { AuditService } from "../../audit/index.js";
import type { AccountsService } from "../../auth/index.js";
import type { CitiesService } from "../../cities/index.js";
import { RestaurantsRepository } from "../../restaurants/restaurants.repository.js";
import { RestaurantsService } from "../../restaurants/restaurants.service.js";
import { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuOptionsRepository } from "../menu-options.repository.js";
import { MenuOptionsService } from "../menu-options.service.js";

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

const createRestaurantWithItem = async (): Promise<{ userId: string; restaurantId: string; itemId: string }> => {
  const userId = await createUser();
  const restaurant = await db.orm.public.Restaurant.create({ id: randomUUID(), userId, name: "Nile Grill House" as Varchar<150> });
  const category = await db.orm.public.MenuCategory.create({ id: randomUUID(), restaurantId: restaurant.id, name: "Mains" as Varchar<100> });
  const item = await db.orm.public.MenuItem.create({
    id: randomUUID(),
    restaurantId: restaurant.id,
    categoryId: category.id,
    name: "Mixed Grill" as Varchar<150>,
    basePrice: "150.00" as never,
  });
  return { userId, restaurantId: restaurant.id, itemId: item.id };
};

const putOptionInCart = async (restaurantId: string, itemId: string, groupId: string, valueId: string): Promise<void> => {
  const userId = await createUser();
  const customer = await db.orm.public.Customer.create({ id: randomUUID(), userId, firstName: "Mona", lastName: "Adel" });
  const cart = await db.orm.public.ShoppingCart.create({ id: randomUUID(), customerId: customer.id, restaurantId, subtotal: "170.00" as never });
  const line = await db.orm.public.ShoppingCartItem.create({
    id: randomUUID(),
    shoppingCartId: cart.id,
    menuItemId: itemId,
    quantity: 1,
    unitPrice: "170.00" as never,
    totalPrice: "170.00" as never,
  });
  await db.orm.public.ShoppingCartItemOption.create({ id: randomUUID(), shoppingCartItemId: line.id, optionGroupId: groupId, optionValueId: valueId });
};

const setup = () => {
  const optionsRepository = new MenuOptionsRepository(db);
  const service = new MenuOptionsService(
    db,
    optionsRepository,
    new MenuItemsRepository(db),
    new RestaurantsService(
      db,
      new RestaurantsRepository(db),
      {} as CitiesService,
      {} as AccountsService,
      {} as AuditService,
      {} as FileStorage,
    ),
  );
  return { service, optionsRepository };
};

const groupsOf = (itemId: string) => db.orm.public.MenuItemOptionGroup.where({ menuItemId: itemId }).all();

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const userIds = createdUserIds.splice(0);
  if (keepTestData) return;
  for (const userId of userIds) {
    const customer = await db.orm.public.Customer.where({ userId }).first();
    if (!customer) continue;
    const cart = await db.orm.public.ShoppingCart.where({ customerId: customer.id }).first();
    if (cart) {
      const lines = await db.orm.public.ShoppingCartItem.where({ shoppingCartId: cart.id }).select("id").all();
      for (const line of lines) await db.orm.public.ShoppingCartItemOption.where({ shoppingCartItemId: line.id }).deleteAndCount();
      await db.orm.public.ShoppingCartItem.where({ shoppingCartId: cart.id }).deleteAndCount();
      await db.orm.public.ShoppingCart.where({ id: cart.id }).deleteAndCount();
    }
    await db.orm.public.Customer.where({ id: customer.id }).deleteAndCount();
  }
  for (const userId of userIds) {
    const restaurant = await db.orm.public.Restaurant.where({ userId }).first();
    if (restaurant) {
      const items = await db.orm.public.MenuItem.where({ restaurantId: restaurant.id }).select("id").all();
      for (const { id } of items) {
        const groups = await db.orm.public.MenuItemOptionGroup.where({ menuItemId: id }).select("id").all();
        for (const group of groups) await db.orm.public.MenuItemOptionValue.where({ optionGroupId: group.id }).deleteAndCount();
        await db.orm.public.MenuItemOptionGroup.where({ menuItemId: id }).deleteAndCount();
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

describe("MenuOptionsService (database)", () => {
  it("creates a group with its values and lists them", async () => {
    const { service } = setup();
    const { userId, itemId } = await createRestaurantWithItem();

    const created = await service.createGroup(userId, itemId, {
      name: "Size",
      minSelection: 1,
      isRequired: true,
      values: [{ name: "Regular" }, { name: "Large", priceAdjustment: 20 }],
    });

    expect(created).toMatchObject({ name: "Size", minSelection: 1, maxSelection: 1, isRequired: true });
    expect(await service.listGroups(userId, itemId)).toStrictEqual([created]);
  });

  it("saves no group when one of its values fails", async () => {
    const { service, optionsRepository } = setup();
    const { userId, itemId } = await createRestaurantWithItem();
    const createValues = optionsRepository.createValues.bind(optionsRepository);
    vi.spyOn(optionsRepository, "createValues").mockImplementationOnce(async (groupId, values, client) => {
      await createValues(groupId, values, client);
      return createValues(groupId, values, client);
    });

    await expect(service.createGroup(userId, itemId, { name: "Size", values: [{ name: "Large" }] })).rejects.toMatchObject({
      statusCode: 409,
      code: "OPTION_VALUE_NAME_ALREADY_EXISTS",
    });

    expect(await groupsOf(itemId)).toEqual([]);
  });

  it("answers 409 for a group whose option is in a cart, and keeps the group and its values", async () => {
    const { service } = setup();
    const { userId, restaurantId, itemId } = await createRestaurantWithItem();
    const group = await service.createGroup(userId, itemId, { name: "Size", values: [{ name: "Regular" }, { name: "Large" }] });
    await putOptionInCart(restaurantId, itemId, group.id, group.values[1]?.id ?? "");

    const results = await Promise.allSettled([
      service.deleteGroup(userId, itemId, group.id),
      service.deleteValue(userId, itemId, group.id, group.values[1]?.id ?? ""),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 409, code: "OPTION_IN_USE" } });
    }
    expect(await service.listGroups(userId, itemId)).toStrictEqual([group]);
  });

  it("answers the right 404 at every broken link of the chain, and changes nothing", async () => {
    const { service } = setup();
    const owner = await createRestaurantWithItem();
    const intruder = await createRestaurantWithItem();
    const ownersGroup = await service.createGroup(owner.userId, owner.itemId, { name: "Size", values: [{ name: "Large" }] });
    const intrudersGroup = await service.createGroup(intruder.userId, intruder.itemId, { name: "Extras" });
    const ownersValueId = ownersGroup.values[0]?.id ?? "";

    const foreignItem = await Promise.allSettled([
      service.listGroups(intruder.userId, owner.itemId),
      service.createGroup(intruder.userId, owner.itemId, { name: "Sneaky" }),
      service.updateGroup(intruder.userId, owner.itemId, ownersGroup.id, { name: "Hijacked" }),
      service.deleteValue(intruder.userId, owner.itemId, ownersGroup.id, ownersValueId),
    ]);
    const groupThroughOwnItem = await Promise.allSettled([
      service.updateGroup(intruder.userId, intruder.itemId, ownersGroup.id, { name: "Hijacked" }),
      service.deleteGroup(intruder.userId, intruder.itemId, ownersGroup.id),
      service.createValue(intruder.userId, intruder.itemId, ownersGroup.id, { name: "Sneaky" }),
    ]);
    const valueThroughOwnGroup = await Promise.allSettled([
      service.updateValue(intruder.userId, intruder.itemId, intrudersGroup.id, ownersValueId, { name: "Hijacked" }),
      service.deleteValue(intruder.userId, intruder.itemId, intrudersGroup.id, ownersValueId),
    ]);

    for (const result of foreignItem) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "MENU_ITEM_NOT_FOUND" } });
    }
    for (const result of groupThroughOwnItem) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "OPTION_GROUP_NOT_FOUND" } });
    }
    for (const result of valueThroughOwnGroup) {
      expect(result).toMatchObject({ status: "rejected", reason: { statusCode: 404, code: "OPTION_VALUE_NOT_FOUND" } });
    }
    expect(await service.listGroups(owner.userId, owner.itemId)).toStrictEqual([ownersGroup]);
  });
});
