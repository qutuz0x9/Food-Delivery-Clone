import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FileStorage } from "../../../common/storage/file-storage.js";
import type { UploadedImage } from "../../../middlewares/upload-image.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import type { AuditService } from "../../audit/index.js";
import type { AccountsService } from "../../auth/index.js";
import type { CitiesService } from "../../cities/index.js";
import { RestaurantsRepository } from "../../restaurants/restaurants.repository.js";
import { RestaurantsService } from "../../restaurants/restaurants.service.js";
import { MenuCategoriesRepository } from "../menu-categories.repository.js";
import { MenuItemImagesService } from "../menu-item-images.service.js";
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

class MemoryStorage implements FileStorage {
  readonly keys = new Set<string>();

  async put(key: string): Promise<void> {
    this.keys.add(key);
  }

  async delete(key: string): Promise<void> {
    this.keys.delete(key);
  }
}

const image: UploadedImage = { body: Buffer.from("image bytes"), contentType: "image/png", extension: "png" };

const setup = () => {
  const files = new MemoryStorage();
  const itemsRepository = new MenuItemsRepository(db);
  const restaurantsService = new RestaurantsService(
    db,
    new RestaurantsRepository(db),
    {} as CitiesService,
    {} as AccountsService,
    {} as AuditService,
    files,
  );
  const itemsService = new MenuItemsService(db, itemsRepository, new MenuCategoriesRepository(db), restaurantsService, files);
  const imagesService = new MenuItemImagesService(db, itemsRepository, restaurantsService, files);
  return { files, itemsService, imagesService };
};

const createItem = async (itemsService: MenuItemsService) => {
  const restaurant = await createRestaurant();
  const item = await itemsService.createOne(restaurant.userId, {
    categoryId: restaurant.categoryId,
    name: "Mixed Grill",
    basePrice: 150,
  });
  return { ...restaurant, itemId: item.id };
};

const imagesOf = (itemId: string) => db.orm.public.MenuItemImage.where({ menuItemId: itemId }).all();
const keysOf = async (itemId: string) => (await imagesOf(itemId)).map((row) => row.imageUrl).toSorted();

const releaseTogether = (files: MemoryStorage, uploads: number): void => {
  const put = files.put.bind(files);
  const allStored = Promise.withResolvers<void>();
  let stored = 0;
  vi.spyOn(files, "put").mockImplementation(async (key) => {
    await put(key);
    stored += 1;
    if (stored === uploads) allStored.resolve();
    await allStored.promise;
  });
};

const openConnections = async (count: number): Promise<void> => {
  await Promise.all(Array.from({ length: count }, () => db.orm.public.City.first()));
};

beforeAll(async () => {
  assertTestDatabase();
  await openConnections(5);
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

describe("MenuItemImagesService (database)", () => {
  it("lets exactly one of several uploads take the 10th place, and keeps no file of the others", async () => {
    const { files, itemsService, imagesService } = setup();
    const { userId, itemId } = await createItem(itemsService);
    for (let count = 0; count < 9; count += 1) await imagesService.addImage(userId, itemId, image);
    releaseTogether(files, 5);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => imagesService.addImage(userId, itemId, image)),
    );

    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(4);
    for (const { reason } of rejected) {
      expect(reason).toMatchObject({ statusCode: 409, code: "MENU_ITEM_IMAGE_LIMIT_REACHED" });
    }
    expect(await imagesOf(itemId)).toHaveLength(10);
    expect([...files.keys].toSorted()).toStrictEqual(await keysOf(itemId));
  });

  it("gives each of several uploads at once its own place", async () => {
    const { files, itemsService, imagesService } = setup();
    const { userId, itemId } = await createItem(itemsService);
    releaseTogether(files, 5);

    const added = await Promise.all(Array.from({ length: 5 }, () => imagesService.addImage(userId, itemId, image)));

    expect(added.map(({ displayOrder }) => displayOrder ?? -1).toSorted((a, b) => a - b)).toStrictEqual([0, 1, 2, 3, 4]);
  });

  it("removes the row and the file of one image only", async () => {
    const { files, itemsService, imagesService } = setup();
    const { userId, itemId } = await createItem(itemsService);
    const removed = await imagesService.addImage(userId, itemId, image);
    const kept = await imagesService.addImage(userId, itemId, image);

    await imagesService.removeImage(userId, itemId, removed.id);

    expect((await imagesOf(itemId)).map((row) => row.id)).toStrictEqual([kept.id]);
    expect([...files.keys]).toStrictEqual(await keysOf(itemId));
  });

  it("answers 404 for another restaurant's item and for another item's image, and removes nothing", async () => {
    const { files, itemsService, imagesService } = setup();
    const owner = await createItem(itemsService);
    const intruder = await createItem(itemsService);
    const target = await imagesService.addImage(owner.userId, owner.itemId, image);

    const results = await Promise.allSettled([
      imagesService.addImage(intruder.userId, owner.itemId, image),
      imagesService.removeImage(intruder.userId, owner.itemId, target.id),
      imagesService.removeImage(intruder.userId, intruder.itemId, target.id),
    ]);

    expect(results.map((result) => (result.status === "rejected" ? result.reason.code : "ok"))).toStrictEqual([
      "MENU_ITEM_NOT_FOUND",
      "MENU_ITEM_NOT_FOUND",
      "MENU_ITEM_IMAGE_NOT_FOUND",
    ]);
    expect((await imagesOf(owner.itemId)).map((row) => row.id)).toStrictEqual([target.id]);
    expect(files.keys.size).toBe(1);
  });

  it("deletes the files together with the item", async () => {
    const { files, itemsService, imagesService } = setup();
    const { userId, itemId } = await createItem(itemsService);
    await imagesService.addImage(userId, itemId, image);
    await imagesService.addImage(userId, itemId, image);

    await itemsService.deleteOne(userId, itemId);

    expect(await imagesOf(itemId)).toHaveLength(0);
    expect(files.keys.size).toBe(0);
  });

  it("keeps the rows and the files of an item that can't be deleted because it is in a cart", async () => {
    const { files, itemsService, imagesService } = setup();
    const { userId, restaurantId, itemId } = await createItem(itemsService);
    await imagesService.addImage(userId, itemId, image);
    await putInCart(restaurantId, itemId);

    await expect(itemsService.deleteOne(userId, itemId)).rejects.toMatchObject({ code: "MENU_ITEM_IN_USE" });

    expect(await imagesOf(itemId)).toHaveLength(1);
    expect([...files.keys]).toStrictEqual(await keysOf(itemId));
  });

  it("deletes the item and leaves no file when images are added at the same moment", async () => {
    const { files, itemsService, imagesService } = setup();

    for (let round = 0; round < 5; round += 1) {
      const { userId, itemId } = await createItem(itemsService);
      await imagesService.addImage(userId, itemId, image);

      const [deleted, ...added] = await Promise.allSettled([
        itemsService.deleteOne(userId, itemId),
        ...Array.from({ length: 4 }, () => imagesService.addImage(userId, itemId, image)),
      ]);

      expect(deleted).toStrictEqual({ status: "fulfilled", value: undefined });
      for (const result of added) {
        if (result.status === "rejected") expect(result.reason).toMatchObject({ code: "MENU_ITEM_NOT_FOUND" });
      }
      expect(await imagesOf(itemId)).toHaveLength(0);
      expect(files.keys.size).toBe(0);
    }
  });
});
