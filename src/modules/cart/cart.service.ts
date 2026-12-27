import type { DbClient, TransactionRunner, Tx } from "../../prisma/db.js";
import { CustomerNotFoundError } from "../customers/customers.errors.js";
import type { CustomersService } from "../customers/index.js";
import type { PublicMenuService } from "../menu/index.js";
import { findIdenticalLine, toCents, unitPriceInCents } from "./cart-pricing.js";
import {
  CartItemLimitError,
  CartItemQuantityLimitError,
  CartRestaurantConflictError,
  MAX_LINES_PER_CART,
  MAX_QUANTITY_PER_LINE,
  MenuItemUnavailableError,
} from "./cart.errors.js";
import { toCartResponse } from "./cart.mapper.js";
import type { CartRepository } from "./cart.repository.js";
import type { CartContents, CartResponse, NewCartLine } from "./cart.types.js";
import type { AddCartItemInput } from "./cart.validation.js";

export class CartService {
  private readonly db: TransactionRunner;
  private readonly cartRepository: CartRepository;
  private readonly customersService: Pick<CustomersService, "findProfileByUserId" | "lockProfile">;
  private readonly menuService: Pick<PublicMenuService, "getMenuItem" | "describeItems">;

  constructor(
    db: TransactionRunner,
    cartRepository: CartRepository,
    customersService: Pick<CustomersService, "findProfileByUserId" | "lockProfile">,
    menuService: Pick<PublicMenuService, "getMenuItem" | "describeItems">,
  ) {
    this.db = db;
    this.cartRepository = cartRepository;
    this.customersService = customersService;
    this.menuService = menuService;
  }

  async getCart(userId: string): Promise<CartResponse | null> {
    const customerId = await this.customerIdOf(userId);
    const contents = await this.readCart(customerId);
    return contents ? this.toResponse(contents) : null;
  }

  async addItem(userId: string, input: AddCartItemInput): Promise<CartResponse> {
    const customerId = await this.customerIdOf(userId);
    const item = await this.menuService.getMenuItem(input.menuItemId);
    if (!item.isAvailable) throw new MenuItemUnavailableError();
    const line: NewCartLine = { ...input, unitPriceInCents: unitPriceInCents(item, input.options) };

    const contents = await this.db.transaction(async (tx) => {
      // First: two adds at once would both find no cart, or both read the same quantity.
      await this.customersService.lockProfile(customerId, tx);
      const cartId = await this.cartIdFor(customerId, item.restaurantId, input.replaceCart, tx);
      await this.saveLine(cartId, line, tx);
      await this.refreshSubtotal(cartId, tx);
      const saved = await this.readCart(customerId, tx);
      if (!saved) throw new Error("The cart is gone inside its own transaction");
      return saved;
    });

    return this.toResponse(contents);
  }

  private async cartIdFor(customerId: string, restaurantId: string, replaceCart: boolean, tx: Tx): Promise<string> {
    const cart = await this.cartRepository.findCart(customerId, tx);
    if (cart?.restaurantId === restaurantId) return cart.id;
    if (cart) {
      if (!replaceCart) throw new CartRestaurantConflictError();
      await this.cartRepository.deleteCart(cart.id, tx);
    }
    const created = await this.cartRepository.createCart(customerId, restaurantId, tx);
    return created.id;
  }

  private async saveLine(cartId: string, line: NewCartLine, tx: Tx): Promise<void> {
    const lines = await this.cartRepository.findLines(cartId, tx);
    const options = await this.cartRepository.findLineOptions(
      lines.map((existing) => existing.id),
      tx,
    );
    const identical = findIdenticalLine(lines, options, line);
    if (!identical) {
      if (lines.length >= MAX_LINES_PER_CART) throw new CartItemLimitError();
      await this.cartRepository.insertLine(cartId, line, tx);
      return;
    }

    const quantity = identical.quantity + line.quantity;
    if (quantity > MAX_QUANTITY_PER_LINE) throw new CartItemQuantityLimitError();
    await this.cartRepository.updateLine(identical.id, quantity, line.unitPriceInCents, tx);
  }

  private async refreshSubtotal(cartId: string, tx: Tx): Promise<void> {
    const lines = await this.cartRepository.findLines(cartId, tx);
    const subtotal = lines.reduce((total, line) => total + toCents(line.totalPrice), 0);
    await this.cartRepository.updateSubtotal(cartId, subtotal, tx);
  }

  private async readCart(customerId: string, client?: DbClient): Promise<CartContents | null> {
    const cart = await this.cartRepository.findCart(customerId, client);
    if (!cart) return null;
    const lines = await this.cartRepository.findLines(cart.id, client);
    const options = await this.cartRepository.findLineOptions(
      lines.map((line) => line.id),
      client,
    );
    return { cart, lines, options };
  }

  private async toResponse(contents: CartContents): Promise<CartResponse> {
    const items = await this.menuService.describeItems(contents.lines.map((line) => line.menuItemId));
    return toCartResponse(contents, items);
  }

  private async customerIdOf(userId: string): Promise<string> {
    const customer = await this.customersService.findProfileByUserId(userId);
    if (!customer) throw new CustomerNotFoundError();
    return customer.id;
  }
}
