import type { Request, Response } from "express";
import type { RestaurantOperatingHoursService } from "../restaurant-operating-hours.service.js";
import type { BranchParams } from "../restaurant-branches.validation.js";
import type {
  OperatingHourParams,
  ReplaceOperatingHoursInput,
  UpdateOperatingHourInput,
} from "../restaurant-operating-hours.validation.js";

const branchIdOf = (res: Response): string => (res.locals["validated"] as { params: BranchParams }).params.branchId;

const hourParamsOf = (res: Response): OperatingHourParams =>
  (res.locals["validated"] as { params: OperatingHourParams }).params;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("An operating hours route ran without authenticate before it");
  return req.auth.userId;
};

export class BranchOperatingHoursController {
  private readonly hoursService: RestaurantOperatingHoursService;

  constructor(hoursService: RestaurantOperatingHoursService) {
    this.hoursService = hoursService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    const operatingHours = await this.hoursService.list(userIdOf(req), branchIdOf(res));

    res.status(200).json({ success: true, message: "Operating hours retrieved successfully", data: { operatingHours } });
  };

  replaceWeek = async (req: Request, res: Response): Promise<void> => {
    const operatingHours = await this.hoursService.replaceWeek(
      userIdOf(req),
      branchIdOf(res),
      req.body as ReplaceOperatingHoursInput,
    );

    res.status(200).json({ success: true, message: "Operating hours updated successfully", data: { operatingHours } });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    const { branchId, operatingHourId } = hourParamsOf(res);
    const operatingHour = await this.hoursService.updateOne(
      userIdOf(req),
      branchId,
      operatingHourId,
      req.body as UpdateOperatingHourInput,
    );

    res.status(200).json({ success: true, message: "Operating hour updated successfully", data: { operatingHour } });
  };
}
