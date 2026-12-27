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
import { CartItemLimitError, CartRestaurantConflictError } from "../cart.errors.js";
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
  const service = new CartService(
    db,
    cartRepository,
    new CustomersService(db, customersRepository, {} as AccountsService),
    new PublicMenuService(new PublicMenuRepository(db), new MenuItemsRepository(db)),
  );
  return { service, cartRepository, customersRepository };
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
    if (!held) {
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
});
