import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export class DriverNotFoundError extends NotFoundError {
  constructor() {
    super("Driver profile not found", "DRIVER_NOT_FOUND");
  }
}

export class DriverBusyError extends ConflictError {
  constructor() {
    super("The working city can't change while a delivery is in progress", "DRIVER_BUSY");
  }
}

export class DriverStatusUnchangedError extends ConflictError {
  constructor() {
    super("The driver already has this status", "DRIVER_STATUS_UNCHANGED");
  }
}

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
