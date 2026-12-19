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
  constructor() {
    super({ "branch.cityId": "City not found or not active" });
  }
}
