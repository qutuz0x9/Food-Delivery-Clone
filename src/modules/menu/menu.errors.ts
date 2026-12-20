import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export class MenuCategoryNotFoundError extends NotFoundError {
  constructor() {
    super("Menu category not found", "MENU_CATEGORY_NOT_FOUND");
  }
}

export class MenuCategoryNameInUseError extends ConflictError {
  constructor() {
    super("An active menu category already uses this name", "MENU_CATEGORY_NAME_ALREADY_EXISTS");
  }
}

export class MenuCategoryHasItemsError extends ConflictError {
  constructor() {
    super(
      "This menu category still has menu items; hide it with isActive: false instead",
      "MENU_CATEGORY_HAS_ITEMS",
    );
  }
}

export class MenuItemNotFoundError extends NotFoundError {
  constructor() {
    super("Menu item not found", "MENU_ITEM_NOT_FOUND");
  }
}

export class MenuItemNameInUseError extends ConflictError {
  constructor() {
    super("An active menu item already uses this name", "MENU_ITEM_NAME_ALREADY_EXISTS");
  }
}

export class MenuItemInUseError extends ConflictError {
  constructor() {
    super("This menu item is in a cart or an order; hide it with isActive: false instead", "MENU_ITEM_IN_USE");
  }
}

export class MenuItemCategoryNotAvailableError extends ValidationError {
  constructor() {
    super({ categoryId: "Menu category not found or not active" });
  }
}
