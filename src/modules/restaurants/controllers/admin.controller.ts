import type { Request, Response } from "express";
import type { RestaurantsService } from "../restaurants.service.js";
import type { AdminRestaurantListQuery, RestaurantParams } from "../restaurants.validation.js";

const validatedQuery = (res: Response): AdminRestaurantListQuery =>
  (res.locals["validated"] as { query: AdminRestaurantListQuery }).query;

const restaurantIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: RestaurantParams }).params.restaurantId;

export class AdminRestaurantsController {
  private readonly restaurantsService: RestaurantsService;

  constructor(restaurantsService: RestaurantsService) {
    this.restaurantsService = restaurantsService;
  }

  list = async (_req: Request, res: Response): Promise<void> => {
    const { items, pagination } = await this.restaurantsService.listForAdmin(validatedQuery(res));

    res.status(200).json({
      success: true,
      message: "Restaurants retrieved successfully",
      data: { restaurants: items, pagination },
    });
  };

  getOne = async (_req: Request, res: Response): Promise<void> => {
    const restaurant = await this.restaurantsService.getForAdmin(restaurantIdOf(res));

    res.status(200).json({ success: true, message: "Restaurant retrieved successfully", data: { restaurant } });
  };
}
