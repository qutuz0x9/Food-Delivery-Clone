import { randomUUID } from "node:crypto";
import type { Numeric, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type DbClient, type Tx } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import type { AccountsService } from "../../auth/index.js";
import { CustomersRepository } from "../../customers/customers.repository.js";
import { CustomersService } from "../../customers/customers.service.js";
import { MenuItemsRepository } from "../../menu/menu-items.repository.js";
import { PublicMenuRepository } from "../../menu/public-menu.repository.js";
import { PublicMenuService } from "../../menu/public-menu.service.js";
import { CartItemLimitError, CartItemNotFoundError, CartRestaurantConflictError } from "../cart.errors.js";
import { CartRepository } from "../cart.repository.js";
import { CartService } from "../cart.service.js";
import type { AddCartItemInput } from "../cart.validation.js";

interface Restaurant {
  readonly restaurantId: string;
  readonly userId: string;
  readonly categoryId: string;
  readonly branchId: string;
  readonly itemIds: readonly [string, string];
}

const createdRestaurants: Restaurant[] = [];
const createdCustomers: { userId: string; customerId: string }[] = [];
const createdCities: string[] = [];

const createUser = async (): Promise<string> => {
  const id = randomUUID();
  await db.orm.identity.User.create({
    id,
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2015${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  return id;
};

const createCustomer = async (): Promise<{ userId: string; customerId: string }> => {
  const userId = await createUser();
  const customer = await db.orm.public.Customer.create({ id: randomUUID(), userId, firstName: "John", lastName: "Doe" });
  const rows = { userId, customerId: customer.id };
  createdCustomers.push(rows);
  return rows;
};

const createRestaurant = async (): Promise<Restaurant> => {
  const cityId = randomUUID();
  await db.orm.public.City.create({
    id: cityId,
    name: `City ${cityId}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCities.push(cityId);

  const userId = await createUser();
  const restaurantId = randomUUID();
  await db.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: "Nile Grill House" as Varchar<150>,
    status: "approved",
  });
  const branchId = randomUUID();
  await db.orm.public.RestaurantBranch.create({
    id: branchId,
    restaurantId,
    cityId,
    label: "Main" as Varchar<100>,
    street: "15 Ramses St",
    latitude: "30.056100" as Numeric<9, 6>,
    longitude: "31.239400" as Numeric<9, 6>,
  });
  const categoryId = randomUUID();
  await db.orm.public.MenuCategory.create({ id: categoryId, restaurantId, name: "Grills" as Varchar<100> });

  const itemIds: [string, string] = [randomUUID(), randomUUID()];
  for (const [index, id] of itemIds.entries()) {
    await db.orm.public.MenuItem.create({
      id,
      restaurantId,
      categoryId,
      name: `Dish ${index}` as Varchar<150>,
      basePrice: "10.10" as Numeric<10, 2>,
    });
  }

  const restaurant = { restaurantId, userId, categoryId, branchId, itemIds };
  createdRestaurants.push(restaurant);
  return restaurant;
};

const input = (menuItemId: string, overrides: Partial<AddCartItemInput> = {}): AddCartItemInput => ({
  menuItemId,
  quantity: 1,
  specialInstructions: null,
  options: [],
  replaceCart: false,
  ...overrides,
});

const setup = () => {
  const cartRepository = new CartRepository(db);
  const customersRepository = new CustomersRepository(db);
  const menuService = new PublicMenuService(new PublicMenuRepository(db), new MenuItemsRepository(db));
  const service = new CartService(
    db,
    cartRepository,
    new CustomersService(db, customersRepository, {} as AccountsService),
    menuService,
  );
  return { service, cartRepository, customersRepository, menuService };
};

// Holds the first transaction right after its read until the second one has arrived, so both race for real.
const holdFirstReaderUntilBothArrive = (
  cartRepository: CartRepository,
  customersRepository: CustomersRepository,
  read: "findCart" | "findLines",
): void => {
  const arrived = new Set<DbClient>();
  let release = (): void => undefined;
  const bothArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  const arrive = (client: DbClient): void => {
    if (client === db) return;
    arrived.add(client);
    if (arrived.size === 2) release();
  };
  let held = false;

  const lockCustomer = customersRepository.lockCustomer.bind(customersRepository);
  vi.spyOn(customersRepository, "lockCustomer").mockImplementation(async (customerId: string, tx: Tx) => {
    arrive(tx);
    await lockCustomer(customerId, tx);
  });
  const original = cartRepository[read].bind(cartRepository);
  vi.spyOn(cartRepository, read).mockImplementation(async (id: string, client: DbClient = db) => {
    arrive(client);
    const result = await original(id, client);
    if (!held && client !== db) {
      held = true;
      await bothArrived;
    }
    return result as never;
  });
};

const cartOf = async (customerId: string) => {
  const repository = new CartRepository(db);
  const cart = await repository.findCart(customerId);
  if (!cart) return null;
  const lines = await repository.findLines(cart.id);
  return {
    restaurantId: cart.restaurantId,
    subtotal: Number(cart.subtotal),
    lines: lines.map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity })),
  };
};

const twoLines = async (service: CartService, userId: string, itemIds: Restaurant["itemIds"]) => {
  await service.addItem(userId, input(itemIds[0]));
  const cart = await service.addItem(userId, input(itemIds[1]));
  return [cart.items[0]!.id, cart.items[1]!.id] as const;
};

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const customers = createdCustomers.splice(0);
  const restaurants = createdRestaurants.splice(0);
  const cities = createdCities.splice(0);
  if (keepTestData) return;

  const repository = new CartRepository(db);
  for (const { userId, customerId } of customers) {
    const cart = await repository.findCart(customerId);
    if (cart) await repository.deleteCart(cart.id);
    await db.orm.public.Customer.where({ id: customerId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
  for (const { restaurantId, userId, categoryId, branchId, itemIds } of restaurants) {
    for (const id of itemIds) await db.orm.public.MenuItem.where({ id }).deleteAndCount();
    await db.orm.public.MenuCategory.where({ id: categoryId }).deleteAndCount();
    await db.orm.public.RestaurantBranch.where({ id: branchId }).deleteAndCount();
    await db.orm.public.Restaurant.where({ id: restaurantId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
  for (const id of cities) await db.orm.public.City.where({ id }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("CartService (database)", () => {
  describe("addItem", () => {
    it("creates one cart with both lines when two first adds arrive at the same moment", async () => {
      const { service, cartRepository, customersRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      holdFirstReaderUntilBothArrive(cartRepository, customersRepository, "findCart");

      const results = await Promise.allSettled([
        service.addItem(userId, input(itemIds[0])),
        service.addItem(userId, input(itemIds[1])),
      ]);
      const cart = await cartOf(customerId);

      expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
      expect(cart?.lines).toHaveLength(2);
      expect(cart?.subtotal).toBe(20.2);
    });

    it("loses no add when the same line is raised twice at the same moment", async () => {
      const { service, cartRepository, customersRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      await service.addItem(userId, input(itemIds[0]));
      holdFirstReaderUntilBothArrive(cartRepository, customersRepository, "findLines");

      await Promise.allSettled([service.addItem(userId, input(itemIds[0])), service.addItem(userId, input(itemIds[0]))]);
      const cart = await cartOf(customerId);

      expect(cart?.lines).toStrictEqual([{ menuItemId: itemIds[0], quantity: 3 }]);
      expect(cart?.subtotal).toBe(30.3);
    });

    it("lets only one of two new lines into a cart that has 49", async () => {
      const { service, cartRepository, customersRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      await service.addItem(userId, input(itemIds[0]));
      const { id: cartId } = (await cartRepository.findCart(customerId))!;
      for (let index = 2; index <= 49; index += 1) {
        const line = { menuItemId: itemIds[0], quantity: 1, unitPriceInCents: 1010, options: [] };
        await cartRepository.insertLine(cartId, { ...line, specialInstructions: `Note ${index}` });
      }
      holdFirstReaderUntilBothArrive(cartRepository, customersRepository, "findLines");

      const results = await Promise.allSettled([
        service.addItem(userId, input(itemIds[0], { specialInstructions: "Extra A" })),
        service.addItem(userId, input(itemIds[0], { specialInstructions: "Extra B" })),
      ]);
      const rejected = results.find((result) => result.status === "rejected");
      const cart = await cartOf(customerId);

      expect(results.map((result) => result.status).toSorted()).toStrictEqual(["fulfilled", "rejected"]);
      expect(rejected?.reason).toBeInstanceOf(CartItemLimitError);
      expect(cart?.lines).toHaveLength(50);
    });

    it("lets one restaurant win when two first adds name two restaurants", async () => {
      const { service, cartRepository, customersRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const first = await createRestaurant();
      const second = await createRestaurant();
      holdFirstReaderUntilBothArrive(cartRepository, customersRepository, "findCart");

      const results = await Promise.allSettled([
        service.addItem(userId, input(first.itemIds[0])),
        service.addItem(userId, input(second.itemIds[0])),
      ]);
      const rejected = results.find((result) => result.status === "rejected");
      const cart = await cartOf(customerId);

      expect(results.map((result) => result.status).toSorted()).toStrictEqual(["fulfilled", "rejected"]);
      expect(rejected?.reason).toBeInstanceOf(CartRestaurantConflictError);
      expect(cart?.lines).toHaveLength(1);
    });

    it("keeps the old cart when saving the new line of a replacement fails", async () => {
      const { service, cartRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const old = await createRestaurant();
      const next = await createRestaurant();
      await service.addItem(userId, input(old.itemIds[0], { quantity: 2 }));
      vi.spyOn(cartRepository, "insertLine").mockRejectedValueOnce(new Error("line write failed"));

      await expect(service.addItem(userId, input(next.itemIds[0], { replaceCart: true }))).rejects.toThrow(
        "line write failed",
      );

      expect(await cartOf(customerId)).toStrictEqual({
        restaurantId: old.restaurantId,
        subtotal: 20.2,
        lines: [{ menuItemId: old.itemIds[0], quantity: 2 }],
      });
    });

    it("saves no cart and no line when the subtotal write fails", async () => {
      const { service, cartRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      vi.spyOn(cartRepository, "updateSubtotal").mockRejectedValueOnce(new Error("subtotal write failed"));

      await expect(service.addItem(userId, input(itemIds[0]))).rejects.toThrow("subtotal write failed");

      expect(await cartOf(customerId)).toBeNull();
    });
  });

  describe("removeItem and clearCart", () => {
    it("keeps the subtotal right, and deletes the cart with its last line", async () => {
      const { service } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      const [first, second] = await twoLines(service, userId, itemIds);

      await service.removeItem(userId, first);
      const afterOne = await cartOf(customerId);
      await service.removeItem(userId, second);

      expect(afterOne?.subtotal).toBe(10.1);
      expect(afterOne?.lines).toHaveLength(1);
      expect(await cartOf(customerId)).toBeNull();
    });

    it("clears the cart with all its lines", async () => {
      const { service } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      await twoLines(service, userId, itemIds);

      await service.clearCart(userId);

      expect(await cartOf(customerId)).toBeNull();
    });

    it("answers not found for another customer's line and leaves it alone", async () => {
      const { service } = setup();
      const owner = await createCustomer();
      const stranger = await createCustomer();
      const { itemIds } = await createRestaurant();
      const [lineId] = await twoLines(service, owner.userId, itemIds);
      await service.addItem(stranger.userId, input(itemIds[0]));

      await expect(service.removeItem(stranger.userId, lineId)).rejects.toThrow(CartItemNotFoundError);
      await expect(service.updateItem(stranger.userId, lineId, { quantity: 9 })).rejects.toThrow(CartItemNotFoundError);
      expect((await cartOf(owner.customerId))?.lines.map((line) => line.quantity)).toStrictEqual([1, 1]);
    });
  });

  describe("updateItem", () => {
    it("joins two lines that become identical and keeps the subtotal right", async () => {
      const { service } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      await service.addItem(userId, input(itemIds[0], { quantity: 2 }));
      const cart = await service.addItem(userId, input(itemIds[0], { specialInstructions: "No onions" }));
      const noted = cart.items.find((item) => item.specialInstructions === "No onions")!;

      const changed = await service.updateItem(userId, noted.id, { specialInstructions: null });

      expect(changed.items.map((item) => [item.id, item.quantity])).toStrictEqual([[noted.id, 3]]);
      expect((await cartOf(customerId))?.subtotal).toBe(30.3);
    });

    it("answers not found when the line is removed before the change gets the lock", async () => {
      const { service, menuService } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      const [lineId] = await twoLines(service, userId, itemIds);
      const getMenuItem = menuService.getMenuItem.bind(menuService);
      vi.spyOn(menuService, "getMenuItem").mockImplementationOnce(async (menuItemId) => {
        const item = await getMenuItem(menuItemId);
        await service.removeItem(userId, lineId);
        return item;
      });

      await expect(service.updateItem(userId, lineId, { quantity: 3 })).rejects.toThrow(CartItemNotFoundError);
      expect((await cartOf(customerId))?.subtotal).toBe(10.1);
    });

    it("keeps the subtotal right when a change and a remove arrive at the same moment", async () => {
      const { service, cartRepository, customersRepository } = setup();
      const { userId, customerId } = await createCustomer();
      const { itemIds } = await createRestaurant();
      const [first, second] = await twoLines(service, userId, itemIds);
      holdFirstReaderUntilBothArrive(cartRepository, customersRepository, "findLines");

      const results = await Promise.allSettled([
        service.updateItem(userId, first, { quantity: 3 }),
        service.removeItem(userId, second),
      ]);
      const cart = await cartOf(customerId);

      expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
      expect(cart?.subtotal).toBe(30.3);
      expect(cart?.lines.map((line) => line.quantity)).toStrictEqual([3]);
    });
  });
});
