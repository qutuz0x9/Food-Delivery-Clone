import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export const MAX_QUANTITY_PER_LINE = 99;
export const MAX_LINES_PER_CART = 50;

export class CartItemNotFoundError extends NotFoundError {
  constructor() {
    super("Cart item not found", "CART_ITEM_NOT_FOUND");
  }
}

export class MenuItemUnavailableError extends ConflictError {
  constructor() {
    super("This menu item is not available right now", "MENU_ITEM_UNAVAILABLE");
  }
}

export class CartRestaurantConflictError extends ConflictError {
  constructor() {
    super("Your cart has items from another restaurant", "CART_RESTAURANT_CONFLICT");
  }
}

export class CartItemQuantityLimitError extends ConflictError {
  constructor() {
    super(`A cart line can hold at most ${MAX_QUANTITY_PER_LINE}`, "CART_ITEM_QUANTITY_LIMIT");
  }
}

export class CartItemLimitError extends ConflictError {
  constructor() {
    super(`A cart can hold at most ${MAX_LINES_PER_CART} lines`, "CART_ITEM_LIMIT");
  }
}

export class CartOptionsError extends ValidationError {
  constructor(message: string) {
    super({ options: message });
  }
}
