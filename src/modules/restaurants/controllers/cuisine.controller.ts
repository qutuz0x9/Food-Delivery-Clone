import type { Request, Response } from "express";
import type { RestaurantCuisinesService } from "../restaurant-cuisines.service.js";
import type { CreateCuisineInput, CuisineParams, UpdateCuisineInput } from "../restaurant-cuisines.validation.js";

const cuisineIdOf = (res: Response): string => (res.locals["validated"] as { params: CuisineParams }).params.cuisineId;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A cuisine route ran without authenticate before it");
  return req.auth.userId;
};

export class RestaurantCuisineController {
  private readonly cuisinesService: RestaurantCuisinesService;

  constructor(cuisinesService: RestaurantCuisinesService) {
    this.cuisinesService = cuisinesService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    const cuisines = await this.cuisinesService.list(userIdOf(req));

    res.status(200).json({ success: true, message: "Cuisines retrieved successfully", data: { cuisines } });
  };

  createOne = async (req: Request, res: Response): Promise<void> => {
    const cuisine = await this.cuisinesService.createOne(userIdOf(req), req.body as CreateCuisineInput);

    res.status(201).json({ success: true, message: "Cuisine created successfully", data: { cuisine } });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    const cuisine = await this.cuisinesService.updateOne(userIdOf(req), cuisineIdOf(res), req.body as UpdateCuisineInput);

    res.status(200).json({ success: true, message: "Cuisine updated successfully", data: { cuisine } });
  };

  deleteOne = async (req: Request, res: Response): Promise<void> => {
    await this.cuisinesService.deleteOne(userIdOf(req), cuisineIdOf(res));

    res.status(200).json({ success: true, message: "Cuisine deleted successfully", data: null });
  };
}
