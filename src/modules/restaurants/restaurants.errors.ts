import { ValidationError } from "../../common/errors/http-errors.js";

export class BranchCityNotAvailableError extends ValidationError {
  constructor() {
    super({ "branch.cityId": "City not found or not active" });
  }
}
