import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/http-errors.js";

export class DriverNotFoundError extends NotFoundError {
  constructor() {
    super("Driver profile not found", "DRIVER_NOT_FOUND");
  }
}

export class DriverBusyError extends ConflictError {
  constructor(message = "The working city can't change while a delivery is in progress") {
    super(message, "DRIVER_BUSY");
  }
}

export class DriverVehicleNotFoundError extends NotFoundError {
  constructor() {
    super("Vehicle not found", "DRIVER_VEHICLE_NOT_FOUND");
  }
}

export class DriverStatusUnchangedError extends ConflictError {
  constructor() {
    super("The driver already has this status", "DRIVER_STATUS_UNCHANGED");
  }
}

export const MAX_DOCUMENTS_PER_DRIVER = 20;

export class DriverDocumentNotFoundError extends NotFoundError {
  constructor() {
    super("Driver document not found", "DRIVER_DOCUMENT_NOT_FOUND");
  }
}

export class DriverDocumentVerifiedError extends ConflictError {
  constructor() {
    super("A verified document can't be deleted", "DRIVER_DOCUMENT_VERIFIED");
  }
}

export class DriverDocumentStatusUnchangedError extends ConflictError {
  constructor() {
    super("The document already has this status", "DRIVER_DOCUMENT_STATUS_UNCHANGED");
  }
}

export class DriverDocumentExpiredError extends ConflictError {
  constructor() {
    super("A document past its expiry date can't be verified", "DRIVER_DOCUMENT_EXPIRED");
  }
}

export class DriverDocumentLimitReachedError extends ConflictError {
  constructor() {
    super(`A driver can have at most ${MAX_DOCUMENTS_PER_DRIVER} documents`, "DRIVER_DOCUMENT_LIMIT_REACHED");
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
