import { NotFoundError } from "../../common/errors/http-errors.js";

export class AdminNotFoundError extends NotFoundError {
  constructor() {
    super("Administrator profile not found", "ADMIN_NOT_FOUND");
  }
}
