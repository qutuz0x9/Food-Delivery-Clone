import type { Request, Response } from "express";
import type { RestaurantBranchesService } from "../restaurant-branches.service.js";
import type {
  BranchAvailabilityInput,
  BranchParams,
  CreateBranchInput,
  UpdateBranchInput,
} from "../restaurant-branches.validation.js";

const branchIdOf = (res: Response): string => (res.locals["validated"] as { params: BranchParams }).params.branchId;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A branch route ran without authenticate before it");
  return req.auth.userId;
};

export class RestaurantBranchController {
  private readonly branchesService: RestaurantBranchesService;

  constructor(branchesService: RestaurantBranchesService) {
    this.branchesService = branchesService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    const branches = await this.branchesService.list(userIdOf(req));

    res.status(200).json({ success: true, message: "Branches retrieved successfully", data: { branches } });
  };

  createOne = async (req: Request, res: Response): Promise<void> => {
    const branch = await this.branchesService.createOne(userIdOf(req), req.body as CreateBranchInput);

    res.status(201).json({ success: true, message: "Branch created successfully", data: { branch } });
  };

  getOne = async (req: Request, res: Response): Promise<void> => {
    const branch = await this.branchesService.getOne(userIdOf(req), branchIdOf(res));

    res.status(200).json({ success: true, message: "Branch retrieved successfully", data: { branch } });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    const branch = await this.branchesService.updateOne(userIdOf(req), branchIdOf(res), req.body as UpdateBranchInput);

    res.status(200).json({ success: true, message: "Branch updated successfully", data: { branch } });
  };

  updateAvailability = async (req: Request, res: Response): Promise<void> => {
    const availability = await this.branchesService.setAvailability(
      userIdOf(req),
      branchIdOf(res),
      req.body as BranchAvailabilityInput,
    );

    res.status(200).json({ success: true, message: "Branch availability updated successfully", data: availability });
  };
}
