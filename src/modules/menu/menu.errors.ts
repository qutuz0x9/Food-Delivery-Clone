import { ConflictError, NotFoundError } from "../../common/errors/http-errors.js";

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
