import { NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export class CustomerNotFoundError extends NotFoundError {
  constructor() {
    super("Customer profile not found", "CUSTOMER_NOT_FOUND");
  }
}

export class DeliveryAddressNotFoundError extends NotFoundError {
  constructor() {
    super("Delivery address not found", "DELIVERY_ADDRESS_NOT_FOUND");
  }
}

export class DeliveryCityNotAvailableError extends ValidationError {
  constructor() {
    super({ cityId: "City not found or not active" });
  }
}
