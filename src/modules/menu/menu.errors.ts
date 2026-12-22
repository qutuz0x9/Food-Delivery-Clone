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

export const MAX_IMAGES_PER_ITEM = 10;

export class MenuItemImageNotFoundError extends NotFoundError {
  constructor() {
    super("Menu item image not found", "MENU_ITEM_IMAGE_NOT_FOUND");
  }
}

export class MenuItemImageLimitReachedError extends ConflictError {
  constructor() {
    super(`A menu item can have at most ${MAX_IMAGES_PER_ITEM} images`, "MENU_ITEM_IMAGE_LIMIT_REACHED");
  }
}

export class OptionGroupNotFoundError extends NotFoundError {
  constructor() {
    super("Option group not found", "OPTION_GROUP_NOT_FOUND");
  }
}

export class OptionValueNotFoundError extends NotFoundError {
  constructor() {
    super("Option value not found", "OPTION_VALUE_NOT_FOUND");
  }
}

export class OptionGroupNameInUseError extends ConflictError {
  constructor() {
    super("This menu item already has an option group with this name", "OPTION_GROUP_NAME_ALREADY_EXISTS");
  }
}

export class OptionValueNameInUseError extends ConflictError {
  constructor() {
    super("This option group already has an option with this name", "OPTION_VALUE_NAME_ALREADY_EXISTS");
  }
}

export class OptionInUseError extends ConflictError {
  constructor() {
    super("This option is in a cart or an order and can't be deleted", "OPTION_IN_USE");
  }
}

export const SELECTION_MESSAGES = {
  range: "maxSelection must be at least 1 and not below minSelection",
  required: "A required group needs a minSelection of at least 1",
} as const;

export class OptionSelectionRangeError extends ValidationError {
  constructor() {
    super({ maxSelection: SELECTION_MESSAGES.range });
  }
}

export class OptionRequiredNeedsMinError extends ValidationError {
  constructor() {
    super({ minSelection: SELECTION_MESSAGES.required });
  }
}
