import { randomUUID } from "node:crypto";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient } from "../../prisma/db.js";
import { MenuItemNotFoundError } from "../menu/menu.errors.js";
import { fromCents } from "./cart-pricing.js";
import { CartOptionsError } from "./cart.errors.js";
import type {
  CartLineOptionWithNamesRow,
  CartLineRow,
  CartLineWithItemRow,
  CartRow,
  CartWithRestaurantRow,
  NewCartLine,
} from "./cart.types.js";

const ITEM_FK = "shopping_cart_items_menu_item_id_fkey";
const OPTION_FKS: ReadonlySet<string> = new Set([
  "shopping_cart_item_options_option_group_id_fkey",
  "shopping_cart_item_options_option_value_id_fkey",
]);

// The dish or an option was deleted between the service's check and this insert.
const translateInsertError = (error: unknown): unknown => {
  const { sqlState, constraint } =
    typeof error === "object" && error !== null ? (error as { sqlState?: unknown; constraint?: unknown }) : {};
  if (sqlState !== "23503" || typeof constraint !== "string") return error;
  if (constraint === ITEM_FK) return new MenuItemNotFoundError();
  if (OPTION_FKS.has(constraint)) return new CartOptionsError("An option is no longer offered");
  return error;
};

const toMoney = (cents: number): CartLineRow["unitPrice"] => fromCents(cents) as CartLineRow["unitPrice"];

export class CartRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findCart(customerId: string, client: DbClient = this.db): Promise<CartWithRestaurantRow | null> {
    const cart = await client.orm.public.ShoppingCart.where({ customerId })
      .include("restaurant", (restaurant) => restaurant.select("name"))
      .first();
    return cart;
  }

  async findLines(cartId: string, client: DbClient = this.db): Promise<CartLineWithItemRow[]> {
    const lines = await client.orm.public.ShoppingCartItem.where({ shoppingCartId: cartId })
      .include("menuItem", (item) => item.select("name"))
      .all();
    // Lines have no created_at column, so the order is the dish name, then the id.
    return lines.toSorted(
      (a, b) => (a.menuItem?.name ?? "").localeCompare(b.menuItem?.name ?? "") || a.id.localeCompare(b.id),
    );
  }

  async findLineOptions(
    lineIds: readonly string[],
    client: DbClient = this.db,
  ): Promise<CartLineOptionWithNamesRow[]> {
    if (lineIds.length === 0) return [];
    const options = await client.orm.public.ShoppingCartItemOption.where((option) =>
      option.shoppingCartItemId.in([...lineIds]),
    )
      .include("optionGroup", (group) => group.select("name"))
      .include("optionValue", (value) => value.select("name", "priceAdjustment"))
      .orderBy([(option) => option.createdAt.asc(), (option) => option.id.asc()])
      .all();
    return options;
  }

  async createCart(customerId: string, restaurantId: string, client: DbClient = this.db): Promise<CartRow> {
    // The cart ids have no database default, and neither has subtotal.
    return client.orm.public.ShoppingCart.create({
      id: randomUUID(),
      customerId,
      restaurantId,
      subtotal: "0.00" as CartRow["subtotal"],
    });
  }

  async insertLine(cartId: string, line: NewCartLine, client: DbClient = this.db): Promise<void> {
    try {
      const { id } = await client.orm.public.ShoppingCartItem.create({
        id: randomUUID(),
        shoppingCartId: cartId,
        menuItemId: line.menuItemId,
        quantity: line.quantity,
        unitPrice: toMoney(line.unitPriceInCents),
        totalPrice: toMoney(line.unitPriceInCents * line.quantity),
        specialInstructions: line.specialInstructions,
      });
      await this.insertOptions(id, line.options, client);
    } catch (error) {
      throw translateInsertError(error);
    }
  }

  async updateLine(lineId: string, quantity: number, unitPriceInCents: number, client: DbClient = this.db): Promise<void> {
    await client.orm.public.ShoppingCartItem.where({ id: lineId }).updateAndCount({
      quantity,
      unitPrice: toMoney(unitPriceInCents),
      totalPrice: toMoney(unitPriceInCents * quantity),
    });
  }

  async replaceLine(lineId: string, line: NewCartLine, client: DbClient = this.db): Promise<void> {
    try {
      await client.orm.public.ShoppingCartItem.where({ id: lineId }).updateAndCount({
        quantity: line.quantity,
        unitPrice: toMoney(line.unitPriceInCents),
        totalPrice: toMoney(line.unitPriceInCents * line.quantity),
        specialInstructions: line.specialInstructions,
      });
      await this.deleteOptions([lineId], client);
      await this.insertOptions(lineId, line.options, client);
    } catch (error) {
      throw translateInsertError(error);
    }
  }

  async deleteLine(lineId: string, client: DbClient = this.db): Promise<void> {
    await this.deleteOptions([lineId], client);
    await client.orm.public.ShoppingCartItem.where({ id: lineId }).deleteAndCount();
  }

  async updateSubtotal(cartId: string, subtotalInCents: number, client: DbClient = this.db): Promise<void> {
    await client.orm.public.ShoppingCart.where({ id: cartId }).updateAndCount({
      subtotal: toMoney(subtotalInCents),
      updatedAt: nowTimestamp(),
    });
  }

  // Options, then lines, then the cart: every foreign key is RESTRICT.
  async deleteCart(cartId: string, client: DbClient = this.db): Promise<void> {
    const lines = await client.orm.public.ShoppingCartItem.where({ shoppingCartId: cartId }).select("id").all();
    await this.deleteOptions(
      lines.map((line) => line.id),
      client,
    );
    await client.orm.public.ShoppingCartItem.where({ shoppingCartId: cartId }).deleteAndCount();
    await client.orm.public.ShoppingCart.where({ id: cartId }).deleteAndCount();
  }

  private async insertOptions(lineId: string, options: NewCartLine["options"], client: DbClient): Promise<void> {
    for (const option of options) {
      await client.orm.public.ShoppingCartItemOption.create({
        id: randomUUID(),
        shoppingCartItemId: lineId,
        optionGroupId: option.optionGroupId,
        optionValueId: option.optionValueId,
      });
    }
  }

  private async deleteOptions(lineIds: readonly string[], client: DbClient): Promise<void> {
    if (lineIds.length === 0) return;
    await client.orm.public.ShoppingCartItemOption.where((option) =>
      option.shoppingCartItemId.in([...lineIds]),
    ).deleteAndCount();
  }
}
