import { ConflictError, ValidationError } from "../../common/errors/http-errors.js";

export class NationalIdInUseError extends ConflictError {
  constructor() {
    super("National id is already registered", "VALUE_ALREADY_IN_USE");
  }
}

export class LicenseNumberInUseError extends ConflictError {
  constructor() {
    super("Licence number is already registered", "VALUE_ALREADY_IN_USE");
  }
}

export class PlateNumberInUseError extends ConflictError {
  constructor() {
    super("Plate number is already registered", "VALUE_ALREADY_IN_USE");
  }
}

export class WorkingCityNotAvailableError extends ValidationError {
  constructor() {
    super({ workingCityId: "City not found or not active" });
  }
}
