import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import { CustomerNotFoundError } from "../../customers/customers.errors.js";
import type { CustomersService } from "../../customers/index.js";
import type { OrderedMenuItem, PublicMenuItemDetailResponse, PublicMenuService } from "../../menu/index.js";
import { MenuItemNotFoundError } from "../../menu/menu.errors.js";
import {
  CartItemLimitError,
  CartItemNotFoundError,
  CartItemQuantityLimitError,
  CartOptionsError,
  CartRestaurantConflictError,
  MenuItemUnavailableError,
} from "../cart.errors.js";
import type { CartRepository } from "../cart.repository.js";
import { CartService } from "../cart.service.js";
import type {
  CartLineOptionWithNamesRow,
  CartLineWithItemRow,
  CartRow,
  CartWithRestaurantRow,
  NewCartLine,
} from "../cart.types.js";
import type { AddCartItemInput } from "../cart.validation.js";

const USER_ID = "user-1";
const CUSTOMER_ID = "customer-1";
const RESTAURANT_ID = "restaurant-1";

const menuItem = (overrides: Partial<PublicMenuItemDetailResponse> = {}): PublicMenuItemDetailResponse =>
  ({
    id: "grill",
    restaurantId: RESTAURANT_ID,
    basePrice: 150,
    isAvailable: true,
    optionGroups: [
      {
        id: "size",
        name: "Size",
        minSelection: 1,
        maxSelection: 1,
        isRequired: true,
        values: [{ id: "large", name: "Large", priceAdjustment: 20, displayOrder: 0 }],
      },
    ],
    ...overrides,
  }) as PublicMenuItemDetailResponse;

const input = (overrides: Partial<AddCartItemInput> = {}): AddCartItemInput => ({
  menuItemId: "grill",
  quantity: 2,
  specialInstructions: null,
  options: [{ optionGroupId: "size", optionValueId: "large" }],
  replaceCart: false,
  ...overrides,
});

const cartRow = (restaurantId = RESTAURANT_ID): CartWithRestaurantRow =>
  ({
    id: "cart-1",
    customerId: CUSTOMER_ID,
    restaurantId,
    subtotal: "340.00",
    updatedAt: "2026-12-27 10:00:00",
    restaurant: { name: "Nile Grill House" },
  }) as unknown as CartWithRestaurantRow;

const lineRow = (overrides: Partial<CartLineWithItemRow> = {}): CartLineWithItemRow =>
  ({
    id: "line-1",
    shoppingCartId: "cart-1",
    menuItemId: "grill",
    quantity: 2,
    unitPrice: "170.00",
    totalPrice: "340.00",
    specialInstructions: null,
    menuItem: { name: "Mixed Grill" },
    ...overrides,
  }) as CartLineWithItemRow;

const optionRow = {
  id: "line-option-1",
  shoppingCartItemId: "line-1",
  optionGroupId: "size",
  optionValueId: "large",
  optionGroup: { name: "Size" },
  optionValue: { name: "Large", priceAdjustment: "20" },
} as unknown as CartLineOptionWithNamesRow;

interface SetupOptions {
  readonly customer?: { id: string } | null;
  readonly item?: PublicMenuItemDetailResponse;
  readonly cart?: CartWithRestaurantRow | null;
  readonly lines?: CartLineWithItemRow[];
  readonly options?: CartLineOptionWithNamesRow[];
  readonly described?: OrderedMenuItem;
}

const setup = ({
  customer = { id: CUSTOMER_ID },
  item = menuItem(),
  cart = cartRow(),
  lines = [lineRow()],
  options = [optionRow],
  described = { imageUrl: "https://cdn.example.com/grill.jpg", isOrderable: true },
}: SetupOptions = {}) => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };

  let currentCart = cart;
  const findCart = vi.fn(async (_customerId: string, _client?: DbClient) => currentCart);
  let currentLines = lines;
  const findLines = vi.fn(async (_cartId: string, _client?: DbClient) => currentLines);
  const findLineOptions = vi.fn(async (_lineIds: readonly string[], _client?: DbClient) => options);
  const createCart = vi.fn(async (_customerId: string, restaurantId: string, _client?: DbClient) => {
    currentCart = cartRow(restaurantId);
    return currentCart as CartRow;
  });
  const insertLine = vi.fn(async (_cartId: string, _line: NewCartLine, _client?: DbClient) => undefined);
  const updateLine = vi.fn(async (_lineId: string, _quantity: number, _cents: number, _client?: DbClient) => undefined);
  const replaceLine = vi.fn(async (_lineId: string, _line: NewCartLine, _client?: DbClient) => undefined);
  const deleteLine = vi.fn(async (lineId: string, _client?: DbClient) => {
    currentLines = currentLines.filter((line) => line.id !== lineId);
  });
  const updateSubtotal = vi.fn(async (_cartId: string, _cents: number, _client?: DbClient) => undefined);
  const deleteCart = vi.fn(async (_cartId: string, _client?: DbClient) => {
    currentCart = null;
  });

  const findProfileByUserId = vi.fn(async (_userId: string) => customer);
  const lockProfile = vi.fn(async (_customerId: string, _tx: Tx) => undefined);
  const getMenuItem = vi.fn(async (_menuItemId: string) => item);
  const describeItems = vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, described])));

  const service = new CartService(
    db as unknown as TransactionRunner,
    {
      findCart,
      findLines,
      findLineOptions,
      createCart,
      insertLine,
      updateLine,
      replaceLine,
      deleteLine,
      updateSubtotal,
      deleteCart,
    } as unknown as CartRepository,
    { findProfileByUserId, lockProfile } as unknown as CustomersService,
    { getMenuItem, describeItems } as unknown as PublicMenuService,
  );

  return {
    service,
    tx,
    db,
    findProfileByUserId,
    lockProfile,
    getMenuItem,
    describeItems,
    findCart,
    createCart,
    insertLine,
    updateLine,
    replaceLine,
    deleteLine,
    updateSubtotal,
    deleteCart,
  };
};

describe("CartService", () => {
  describe("getCart", () => {
    it("returns the caller's cart with names, saved prices, totals and availability", async () => {
      const { service, findCart } = setup();

      const cart = await service.getCart(USER_ID);

      expect(findCart).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, undefined);
      expect(cart).toStrictEqual({
        id: "cart-1",
        restaurant: { id: RESTAURANT_ID, name: "Nile Grill House" },
        items: [
          {
            id: "line-1",
            menuItemId: "grill",
            name: "Mixed Grill",
            imageUrl: "https://cdn.example.com/grill.jpg",
            quantity: 2,
            unitPrice: 170,
            totalPrice: 340,
            specialInstructions: null,
            options: [
              {
                optionGroupId: "size",
                optionGroupName: "Size",
                optionValueId: "large",
                optionValueName: "Large",
                priceAdjustment: 20,
              },
            ],
            isAvailable: true,
          },
        ],
        itemCount: 2,
        subtotal: 340,
        updatedAt: "2026-12-27T10:00:00.000Z",
      });
    });

    it("flags a line whose dish can no longer be ordered", async () => {
      const { service } = setup({ described: { imageUrl: null, isOrderable: false } });

      const cart = await service.getCart(USER_ID);

      expect(cart?.items[0]?.isAvailable).toBe(false);
    });

    it("returns null without reading lines or the menu when there is no cart", async () => {
      const { service, describeItems } = setup({ cart: null });

      expect(await service.getCart(USER_ID)).toBeNull();
      expect(describeItems).not.toHaveBeenCalled();
    });

    it("throws CustomerNotFoundError and never reads a cart without a customer profile", async () => {
      const { service, findCart } = setup({ customer: null });

      await expect(service.getCart(USER_ID)).rejects.toThrow(CustomerNotFoundError);
      expect(findCart).not.toHaveBeenCalled();
    });
  });

  describe("addItem", () => {
    it("locks the customer first, creates the cart and saves the line at the server's price", async () => {
      const { service, tx, lockProfile, findCart, createCart, insertLine } = setup({ cart: null, lines: [] });

      await service.addItem(USER_ID, input());

      expect(lockProfile).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(lockProfile.mock.invocationCallOrder[0]).toBeLessThan(findCart.mock.invocationCallOrder[0] ?? 0);
      expect(createCart).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, RESTAURANT_ID, tx);
      expect(insertLine).toHaveBeenCalledExactlyOnceWith(
        "cart-1",
        expect.objectContaining({ menuItemId: "grill", quantity: 2, unitPriceInCents: 17_000 }),
        tx,
      );
    });

    it("saves the subtotal as the sum of the line totals, on the transaction", async () => {
      const { service, tx, updateSubtotal } = setup({
        lines: [lineRow({ id: "line-1" }), lineRow({ id: "line-2", totalPrice: "0.10" as never })],
      });

      await service.addItem(USER_ID, input({ specialInstructions: "Extra spicy" }));

      expect(updateSubtotal).toHaveBeenCalledExactlyOnceWith("cart-1", 34_010, tx);
    });

    it("raises the quantity of an identical line to 99 at the current price", async () => {
      const { service, tx, updateLine, insertLine, createCart, deleteCart } = setup({
        lines: [lineRow({ quantity: 97, unitPrice: "160.00" as never })],
      });

      await service.addItem(USER_ID, input());

      expect(updateLine).toHaveBeenCalledExactlyOnceWith("line-1", 99, 17_000, tx);
      expect(insertLine).not.toHaveBeenCalled();
      expect(createCart).not.toHaveBeenCalled();
      expect(deleteCart).not.toHaveBeenCalled();
    });

    it("throws CartItemQuantityLimitError and changes nothing when an identical line would pass 99", async () => {
      const { service, updateLine, updateSubtotal } = setup({ lines: [lineRow({ quantity: 98 })] });

      await expect(service.addItem(USER_ID, input())).rejects.toThrow(CartItemQuantityLimitError);
      expect(updateLine).not.toHaveBeenCalled();
      expect(updateSubtotal).not.toHaveBeenCalled();
    });

    it("adds a second line when the note differs", async () => {
      const { service, insertLine, updateLine } = setup();

      await service.addItem(USER_ID, input({ specialInstructions: "No onions" }));

      expect(insertLine).toHaveBeenCalledOnce();
      expect(updateLine).not.toHaveBeenCalled();
    });

    const linesOf = (count: number): CartLineWithItemRow[] =>
      Array.from({ length: count }, (_unused, index) => lineRow({ id: `line-${index + 1}` }));

    it("adds a 50th line", async () => {
      const { service, insertLine } = setup({ lines: linesOf(49) });

      await service.addItem(USER_ID, input({ specialInstructions: "New" }));

      expect(insertLine).toHaveBeenCalledOnce();
    });

    it("throws CartItemLimitError and saves nothing for a 51st line", async () => {
      const { service, insertLine, updateSubtotal } = setup({ lines: linesOf(50) });

      await expect(service.addItem(USER_ID, input({ specialInstructions: "New" }))).rejects.toThrow(CartItemLimitError);
      expect(insertLine).not.toHaveBeenCalled();
      expect(updateSubtotal).not.toHaveBeenCalled();
    });

    it("still raises an existing line in a full cart", async () => {
      const { service, updateLine } = setup({ lines: linesOf(50) });

      await service.addItem(USER_ID, input());

      expect(updateLine).toHaveBeenCalledOnce();
    });

    it("throws CartRestaurantConflictError and writes nothing for another restaurant", async () => {
      const { service, deleteCart, createCart, insertLine } = setup({ cart: cartRow("restaurant-2") });

      await expect(service.addItem(USER_ID, input())).rejects.toThrow(CartRestaurantConflictError);
      expect(deleteCart).not.toHaveBeenCalled();
      expect(createCart).not.toHaveBeenCalled();
      expect(insertLine).not.toHaveBeenCalled();
    });

    it("deletes the other restaurant's cart before creating a new one when replaceCart is true", async () => {
      const { service, tx, deleteCart, createCart } = setup({ cart: cartRow("restaurant-2"), lines: [] });

      await service.addItem(USER_ID, input({ replaceCart: true }));

      expect(deleteCart).toHaveBeenCalledExactlyOnceWith("cart-1", tx);
      expect(createCart).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, RESTAURANT_ID, tx);
      expect(deleteCart.mock.invocationCallOrder[0]).toBeLessThan(createCart.mock.invocationCallOrder[0] ?? 0);
    });

    it("keeps the cart when replaceCart is true for the same restaurant", async () => {
      const { service, deleteCart, createCart } = setup();

      await service.addItem(USER_ID, input({ replaceCart: true }));

      expect(deleteCart).not.toHaveBeenCalled();
      expect(createCart).not.toHaveBeenCalled();
    });

    it("throws CustomerNotFoundError and never reads the menu without a customer profile", async () => {
      const { service, getMenuItem, db } = setup({ customer: null });

      await expect(service.addItem(USER_ID, input())).rejects.toThrow(CustomerNotFoundError);
      expect(getMenuItem).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("passes on MenuItemNotFoundError for a hidden dish and starts no transaction", async () => {
      const { service, getMenuItem, db } = setup();
      getMenuItem.mockRejectedValueOnce(new MenuItemNotFoundError());

      await expect(service.addItem(USER_ID, input({ replaceCart: true }))).rejects.toThrow(MenuItemNotFoundError);
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("throws MenuItemUnavailableError for a sold-out dish and starts no transaction", async () => {
      const { service, db } = setup({ item: menuItem({ isAvailable: false }) });

      await expect(service.addItem(USER_ID, input({ replaceCart: true }))).rejects.toThrow(MenuItemUnavailableError);
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("throws CartOptionsError for a missing required choice and starts no transaction", async () => {
      const { service, db } = setup();

      await expect(service.addItem(USER_ID, input({ options: [] }))).rejects.toThrow(CartOptionsError);
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("updateItem", () => {
    const sizeGroup = {
      id: "size",
      name: "Size",
      minSelection: 1,
      maxSelection: 1,
      isRequired: true,
      values: [
        { id: "large", name: "Large", priceAdjustment: 20, displayOrder: 0 },
        { id: "regular", name: "Regular", priceAdjustment: 0, displayOrder: 1 },
      ],
    };
    const large = { optionGroupId: "size", optionValueId: "large" };
    const regularRow = { ...optionRow, id: "line-option-2", shoppingCartItemId: "line-2", optionValueId: "regular" };

    it("locks the customer, then saves the new quantity at today's price", async () => {
      const { service, tx, lockProfile, replaceLine, deleteLine, updateSubtotal } = setup({
        item: menuItem({ basePrice: 160 }),
      });

      await service.updateItem(USER_ID, "line-1", { quantity: 3 });

      expect(lockProfile).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(replaceLine).toHaveBeenCalledExactlyOnceWith(
        "line-1",
        expect.objectContaining({ quantity: 3, unitPriceInCents: 18_000 }),
        tx,
      );
      expect(deleteLine).not.toHaveBeenCalled();
      expect(updateSubtotal).toHaveBeenCalledExactlyOnceWith("cart-1", expect.any(Number), tx);
    });

    it("clears the note when null is sent", async () => {
      const { service, replaceLine } = setup({ lines: [lineRow({ specialInstructions: "No onions" })] });

      await service.updateItem(USER_ID, "line-1", { specialInstructions: null });

      expect(replaceLine).toHaveBeenCalledExactlyOnceWith(
        "line-1",
        expect.objectContaining({ specialInstructions: null, quantity: 2, options: [large] }),
        expect.anything(),
      );
    });

    it("joins a twin: the edited line keeps its id and the other one is removed", async () => {
      const { service, tx, replaceLine, deleteLine } = setup({
        item: menuItem({ optionGroups: [sizeGroup] }),
        lines: [lineRow(), lineRow({ id: "line-2", quantity: 1 })],
        options: [optionRow, regularRow],
      });

      await service.updateItem(USER_ID, "line-2", { options: [large] });

      expect(deleteLine).toHaveBeenCalledExactlyOnceWith("line-1", tx);
      expect(replaceLine).toHaveBeenCalledExactlyOnceWith(
        "line-2",
        expect.objectContaining({ quantity: 3, options: [large] }),
        tx,
      );
    });

    it("throws CartOptionsError and saves nothing when the dish now requires another choice", async () => {
      const bread = { ...sizeGroup, id: "bread", name: "Bread" };
      const { service, replaceLine } = setup({ item: menuItem({ optionGroups: [sizeGroup, bread] }) });

      await expect(service.updateItem(USER_ID, "line-1", { quantity: 1 })).rejects.toThrow(CartOptionsError);
      expect(replaceLine).not.toHaveBeenCalled();
    });

    const twins = (first: number, second: number) => ({
      lines: [
        lineRow({ quantity: first }),
        lineRow({ id: "line-2", quantity: second, specialInstructions: "No onions" }),
      ],
      options: [optionRow, { ...optionRow, id: "line-option-2", shoppingCartItemId: "line-2" }],
    });

    it("throws CartItemQuantityLimitError and changes nothing when twins would pass 99", async () => {
      const { service, replaceLine, deleteLine, updateSubtotal } = setup(twins(60, 40));

      await expect(service.updateItem(USER_ID, "line-2", { specialInstructions: null })).rejects.toThrow(
        CartItemQuantityLimitError,
      );
      expect(deleteLine).not.toHaveBeenCalled();
      expect(replaceLine).not.toHaveBeenCalled();
      expect(updateSubtotal).not.toHaveBeenCalled();
    });

    it("joins twins that add up to exactly 99", async () => {
      const { service, replaceLine } = setup(twins(59, 40));

      await service.updateItem(USER_ID, "line-2", { specialInstructions: null });

      expect(replaceLine).toHaveBeenCalledExactlyOnceWith(
        "line-2",
        expect.objectContaining({ quantity: 99 }),
        expect.anything(),
      );
    });

    it("keeps the note and options when only the quantity is sent", async () => {
      const { service, tx, replaceLine } = setup({ lines: [lineRow({ specialInstructions: "No onions" })] });

      await service.updateItem(USER_ID, "line-1", { quantity: 5 });

      expect(replaceLine).toHaveBeenCalledExactlyOnceWith(
        "line-1",
        { menuItemId: "grill", quantity: 5, unitPriceInCents: 17_000, specialInstructions: "No onions", options: [large] },
        tx,
      );
    });

    it.each([
      ["the line is not in the cart", {}],
      ["there is no cart", { cart: null }],
    ])("throws CartItemNotFoundError when %s", async (_case, options) => {
      const { service, db, getMenuItem } = setup(options);

      await expect(service.updateItem(USER_ID, "line-9", { quantity: 1 })).rejects.toThrow(CartItemNotFoundError);
      expect(getMenuItem).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("throws MenuItemUnavailableError for a sold-out dish and starts no transaction", async () => {
      const { service, db } = setup({ item: menuItem({ isAvailable: false }) });

      await expect(service.updateItem(USER_ID, "line-1", { quantity: 1 })).rejects.toThrow(MenuItemUnavailableError);
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("passes on MenuItemNotFoundError for a hidden dish and starts no transaction", async () => {
      const { service, db, getMenuItem } = setup();
      getMenuItem.mockRejectedValueOnce(new MenuItemNotFoundError());

      await expect(service.updateItem(USER_ID, "line-1", { quantity: 1 })).rejects.toThrow(MenuItemNotFoundError);
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("removeItem", () => {
    it("removes one line and saves the subtotal of the rest, without asking if the dish is orderable", async () => {
      const { service, tx, lockProfile, getMenuItem, deleteLine, deleteCart, updateSubtotal } = setup({
        lines: [lineRow(), lineRow({ id: "line-2", totalPrice: "170.00" as never })],
      });

      const cart = await service.removeItem(USER_ID, "line-1");

      expect(lockProfile).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(deleteLine).toHaveBeenCalledExactlyOnceWith("line-1", tx);
      expect(updateSubtotal).toHaveBeenCalledExactlyOnceWith("cart-1", 17_000, tx);
      expect(deleteCart).not.toHaveBeenCalled();
      expect(getMenuItem).not.toHaveBeenCalled();
      expect(cart?.items.map((item) => item.id)).toStrictEqual(["line-2"]);
    });

    it("deletes the cart with its last line and returns null", async () => {
      const { service, tx, deleteCart } = setup();

      expect(await service.removeItem(USER_ID, "line-1")).toBeNull();
      expect(deleteCart).toHaveBeenCalledExactlyOnceWith("cart-1", tx);
    });

    it("throws CartItemNotFoundError and deletes nothing for a line that is not in the cart", async () => {
      const { service, deleteLine, deleteCart } = setup();

      await expect(service.removeItem(USER_ID, "line-9")).rejects.toThrow(CartItemNotFoundError);
      expect(deleteLine).not.toHaveBeenCalled();
      expect(deleteCart).not.toHaveBeenCalled();
    });
  });

  describe("clearCart", () => {
    it("locks the customer and deletes the cart", async () => {
      const { service, tx, lockProfile, deleteCart } = setup();

      await service.clearCart(USER_ID);

      expect(lockProfile).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(deleteCart).toHaveBeenCalledExactlyOnceWith("cart-1", tx);
    });

    it("succeeds and deletes nothing when there is no cart", async () => {
      const { service, deleteCart } = setup({ cart: null });

      await expect(service.clearCart(USER_ID)).resolves.toBeUndefined();
      expect(deleteCart).not.toHaveBeenCalled();
    });
  });
});
