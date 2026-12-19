import { ConflictError, NotFoundError } from "../../common/errors/http-errors.js";

export class CityNotFoundError extends NotFoundError {
  constructor() {
    super("City not found", "CITY_NOT_FOUND");
  }
}

export class CityAlreadyExistsError extends ConflictError {
  constructor() {
    super("A city with this name already exists in this country", "CITY_ALREADY_EXISTS");
  }
}
