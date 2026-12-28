import { randomUUID } from "node:crypto";
import type { Numeric, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { MenuItemNotFoundError } from "../../menu/menu.errors.js";
import { CartOptionsError } from "../cart.errors.js";
import { CartRepository } from "../cart.repository.js";
import type { NewCartLine } from "../cart.types.js";

const repository = new CartRepository(db);

const createUser = async (tx: Tx): Promise<string> => {
  const id = randomUUID();
  await tx.orm.identity.User.create({
    id,
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2012${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  return id;
};

const createCustomer = async (tx: Tx): Promise<string> => {
  const userId = await createUser(tx);
  const customer = await tx.orm.public.Customer.create({ id: randomUUID(), userId, firstName: "John", lastName: "Doe" });
  return customer.id;
};

const createMenu = async (tx: Tx) => {
  const userId = await createUser(tx);
  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({
    id: restaurantId,
    userId,
    name: "Nile Grill House" as Varchar<150>,
    status: "approved",
  });
  const categoryId = randomUUID();
  await tx.orm.public.MenuCategory.create({ id: categoryId, restaurantId, name: "Grills" as Varchar<100> });

  const item = async (name: string): Promise<string> => {
    const id = randomUUID();
    await tx.orm.public.MenuItem.create({
      id,
      restaurantId,
      categoryId,
      name: name as Varchar<150>,
      basePrice: "150.00" as Numeric<10, 2>,
    });
    return id;
  };
  const grill = await item("Mixed Grill");
  const falafel = await item("Falafel");
  const groupId = randomUUID();
  await tx.orm.public.MenuItemOptionGroup.create({ id: groupId, menuItemId: grill, name: "Size" });
  const valueId = randomUUID();
  await tx.orm.public.MenuItemOptionValue.create({
    id: valueId,
    optionGroupId: groupId,
    name: "Large",
    priceAdjustment: "20.00" as never,
  });
  return { restaurantId, grill, falafel, groupId, valueId };
};

const newLine = (menuItemId: string, overrides: Partial<NewCartLine> = {}): NewCartLine => ({
  menuItemId,
  quantity: 2,
  unitPriceInCents: 17_010,
  specialInstructions: "No onions",
  options: [],
  ...overrides,
});

afterAll(async () => {
  await db.close();
});

describe("CartRepository (database)", () => {
  describe("findCart", () => {
    it("returns that customer's cart with the restaurant name, and never another customer's", async () => {
      await withRollback(async (tx) => {
        const owner = await createCustomer(tx);
        const other = await createCustomer(tx);
        const { restaurantId } = await createMenu(tx);
        const { id } = await repository.createCart(owner, restaurantId, tx);

        const found = await repository.findCart(owner, tx);

        expect(found).toMatchObject({ id, restaurantId, restaurant: { name: "Nile Grill House" }, updatedAt: null });
        expect(Number(found?.subtotal)).toBe(0);
        expect(await repository.findCart(other, tx)).toBeNull();
      });
    });
  });

  describe("createCart", () => {
    it("refuses a second cart for one customer", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const { restaurantId } = await createMenu(tx);
        await repository.createCart(customerId, restaurantId, tx);

        await expect(repository.createCart(customerId, restaurantId, tx)).rejects.toMatchObject({ sqlState: "23505" });
      });
    });
  });

  describe("insertLine, findLines and findLineOptions", () => {
    it("saves a line with its total and options, and lists lines by dish name", async () => {
      await withRollback(async (tx) => {
        const { restaurantId, grill, falafel, groupId, valueId } = await createMenu(tx);
        const { id: cartId } = await repository.createCart(await createCustomer(tx), restaurantId, tx);

        await repository.insertLine(
          cartId,
          newLine(grill, { options: [{ optionGroupId: groupId, optionValueId: valueId }] }),
          tx,
        );
        await repository.insertLine(cartId, newLine(falafel, { specialInstructions: null, quantity: 1 }), tx);
        const lines = await repository.findLines(cartId, tx);
        const options = await repository.findLineOptions(lines.map((line) => line.id), tx);

        expect(lines.map((line) => line.menuItem?.name)).toStrictEqual(["Falafel", "Mixed Grill"]);
        expect(lines.map((line) => Number(line.totalPrice))).toStrictEqual([170.1, 340.2]);
        expect(lines[1]).toMatchObject({ quantity: 2, specialInstructions: "No onions" });
        expect(options).toMatchObject([
          {
            shoppingCartItemId: lines[1]?.id,
            optionValueId: valueId,
            optionGroup: { name: "Size" },
            optionValue: { name: "Large" },
          },
        ]);
      });
    });

    it("returns no line of another cart", async () => {
      await withRollback(async (tx) => {
        const { restaurantId, grill } = await createMenu(tx);
        const mine = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        const theirs = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        await repository.insertLine(theirs.id, newLine(grill), tx);

        expect(await repository.findLines(mine.id, tx)).toStrictEqual([]);
      });
    });

    it("returns only the options of the asked lines", async () => {
      await withRollback(async (tx) => {
        const { restaurantId, grill, groupId, valueId } = await createMenu(tx);
        const line = newLine(grill, { options: [{ optionGroupId: groupId, optionValueId: valueId }] });
        const mine = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        const theirs = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        await repository.insertLine(mine.id, line, tx);
        await repository.insertLine(theirs.id, line, tx);
        const [asked] = await repository.findLines(mine.id, tx);

        const options = await repository.findLineOptions([asked!.id], tx);

        expect(options.map((option) => option.shoppingCartItemId)).toStrictEqual([asked!.id]);
      });
    });

    it("throws MenuItemNotFoundError when the dish no longer exists", async () => {
      await withRollback(async (tx) => {
        const { restaurantId } = await createMenu(tx);
        const cart = await repository.createCart(await createCustomer(tx), restaurantId, tx);

        await expect(repository.insertLine(cart.id, newLine(randomUUID()), tx)).rejects.toThrow(MenuItemNotFoundError);
      });
    });

    it("throws CartOptionsError when an option no longer exists", async () => {
      await withRollback(async (tx) => {
        const { restaurantId, grill, groupId } = await createMenu(tx);
        const cart = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        const gone = newLine(grill, { options: [{ optionGroupId: groupId, optionValueId: randomUUID() }] });

        await expect(repository.insertLine(cart.id, gone, tx)).rejects.toThrow(CartOptionsError);
      });
    });
  });

  describe("updateLine and updateSubtotal", () => {
    it("saves the new quantity, price, total and subtotal", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const { restaurantId, grill } = await createMenu(tx);
        const cart = await repository.createCart(customerId, restaurantId, tx);
        await repository.insertLine(cart.id, newLine(grill), tx);
        const [line] = await repository.findLines(cart.id, tx);

        await repository.updateLine(line!.id, 3, 18_000, tx);
        await repository.updateSubtotal(cart.id, 54_000, tx);
        const [updated] = await repository.findLines(cart.id, tx);
        const saved = await repository.findCart(customerId, tx);

        expect([updated?.quantity, Number(updated?.unitPrice), Number(updated?.totalPrice)]).toStrictEqual([3, 180, 540]);
        expect(Number(saved?.subtotal)).toBe(540);
        expect(saved?.updatedAt).not.toBeNull();
      });
    });
  });

  describe("deleteCart", () => {
    it("removes the cart, its lines and options, and leaves another cart alone", async () => {
      await withRollback(async (tx) => {
        const owner = await createCustomer(tx);
        const other = await createCustomer(tx);
        const { restaurantId, grill, groupId, valueId } = await createMenu(tx);
        const line = newLine(grill, { options: [{ optionGroupId: groupId, optionValueId: valueId }] });
        const mine = await repository.createCart(owner, restaurantId, tx);
        const theirs = await repository.createCart(other, restaurantId, tx);
        await repository.insertLine(mine.id, line, tx);
        await repository.insertLine(theirs.id, line, tx);

        await repository.deleteCart(mine.id, tx);
        const kept = await repository.findLines(theirs.id, tx);

        expect(await repository.findCart(owner, tx)).toBeNull();
        expect(await repository.findLines(mine.id, tx)).toStrictEqual([]);
        expect(kept).toHaveLength(1);
        expect(await repository.findLineOptions([kept[0]!.id], tx)).toHaveLength(1);
      });
    });
  });

  describe("replaceLine and deleteLine", () => {
    it("replaces a line's values and options, then removes the line with them", async () => {
      await withRollback(async (tx) => {
        const { restaurantId, grill, groupId, valueId } = await createMenu(tx);
        const { id: cartId } = await repository.createCart(await createCustomer(tx), restaurantId, tx);
        const options = [{ optionGroupId: groupId, optionValueId: valueId }];
        await repository.insertLine(cartId, newLine(grill, { options }), tx);
        const [line] = await repository.findLines(cartId, tx);

        await repository.replaceLine(
          line!.id,
          newLine(grill, {
            quantity: 3,
            unitPriceInCents: 18_000,
            specialInstructions: null,
            options,
          }),
          tx,
        );
        const [replaced] = await repository.findLines(cartId, tx);
        const saved = await repository.findLineOptions([line!.id], tx);

        expect(replaced).toMatchObject({ id: line!.id, quantity: 3, specialInstructions: null });
        expect(Number(replaced?.totalPrice)).toBe(540);
        expect(saved.map((option) => option.optionValueId)).toStrictEqual([valueId]);

        await repository.replaceLine(line!.id, newLine(grill), tx);

        expect(await repository.findLineOptions([line!.id], tx)).toStrictEqual([]);

        await repository.replaceLine(line!.id, newLine(grill, { options }), tx);
        await repository.deleteLine(line!.id, tx);

        expect(await repository.findLines(cartId, tx)).toStrictEqual([]);
        expect(await repository.findLineOptions([line!.id], tx)).toStrictEqual([]);
      });
    });
  });
});
