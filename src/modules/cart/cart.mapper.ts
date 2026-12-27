import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { OrderedMenuItem } from "../menu/index.js";
import type { CartContents, CartLineOptionWithNamesRow, CartLineResponse, CartLineWithItemRow, CartResponse } from "./cart.types.js";

const toLineResponse = (
  line: CartLineWithItemRow,
  options: readonly CartLineOptionWithNamesRow[],
  item: OrderedMenuItem | undefined,
): CartLineResponse => ({
  id: line.id,
  menuItemId: line.menuItemId,
  name: line.menuItem?.name ?? "",
  imageUrl: item?.imageUrl ?? null,
  quantity: line.quantity,
  unitPrice: Number(line.unitPrice),
  totalPrice: Number(line.totalPrice),
  specialInstructions: line.specialInstructions,
  options: options
    .filter((option) => option.shoppingCartItemId === line.id)
    .map((option) => ({
      optionGroupId: option.optionGroupId,
      optionGroupName: option.optionGroup?.name ?? "",
      optionValueId: option.optionValueId,
      optionValueName: option.optionValue?.name ?? "",
      priceAdjustment: Number(option.optionValue?.priceAdjustment ?? 0),
    })),
  isAvailable: item?.isOrderable ?? false,
});

export const toCartResponse = (
  { cart, lines, options }: CartContents,
  items: ReadonlyMap<string, OrderedMenuItem>,
): CartResponse => ({
  id: cart.id,
  restaurant: { id: cart.restaurantId, name: cart.restaurant?.name ?? "" },
  items: lines.map((line) => toLineResponse(line, options, items.get(line.menuItemId))),
  itemCount: lines.reduce((total, line) => total + line.quantity, 0),
  subtotal: Number(cart.subtotal),
  updatedAt: cart.updatedAt === null ? null : parseUtcTimestamp(cart.updatedAt).toISOString(),
});
