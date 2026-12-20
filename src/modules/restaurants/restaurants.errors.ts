import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export class RestaurantNotFoundError extends NotFoundError {
  constructor() {
    super("Restaurant profile not found", "RESTAURANT_NOT_FOUND");
  }
}

export class RestaurantNotPendingError extends ConflictError {
  constructor() {
    super("Only a pending restaurant registration can be approved or rejected", "RESTAURANT_NOT_PENDING");
  }
}

export class BranchCityNotAvailableError extends ValidationError {
  constructor(field = "branch.cityId") {
    super({ [field]: "City not found or not active" });
  }
}

export class BranchNotFoundError extends NotFoundError {
  constructor() {
    super("Branch not found", "BRANCH_NOT_FOUND");
  }
}

export class BranchLabelInUseError extends ConflictError {
  constructor() {
    super("This restaurant already has a branch with this label", "BRANCH_LABEL_ALREADY_EXISTS");
  }
}

export class OperatingHourNotFoundError extends NotFoundError {
  constructor() {
    super("Operating hour not found", "OPERATING_HOUR_NOT_FOUND");
  }
}

export class OpenDayNeedsHoursError extends ValidationError {
  constructor() {
    super({
      opensAt: "An open day needs both opensAt and closesAt",
      closesAt: "An open day needs both opensAt and closesAt",
    });
  }
}

export class CuisineNotFoundError extends NotFoundError {
  constructor() {
    super("Cuisine not found", "CUISINE_NOT_FOUND");
  }
}

export class CuisineNameInUseError extends ConflictError {
  constructor() {
    super("This restaurant already has a cuisine with this name", "CUISINE_ALREADY_EXISTS");
  }
}
