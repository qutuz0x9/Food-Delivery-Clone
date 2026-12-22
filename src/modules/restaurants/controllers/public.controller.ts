import type { Request, Response } from "express";
import type { RestaurantsService } from "../restaurants.service.js";
import type { PublicRestaurantListQuery, RestaurantParams } from "../restaurants.validation.js";

const validatedQuery = (res: Response): PublicRestaurantListQuery =>
  (res.locals["validated"] as { query: PublicRestaurantListQuery }).query;

const restaurantIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: RestaurantParams }).params.restaurantId;

export class PublicRestaurantsController {
  private readonly restaurantsService: RestaurantsService;

  constructor(restaurantsService: RestaurantsService) {
    this.restaurantsService = restaurantsService;
  }

  listCuisines = async (_req: Request, res: Response): Promise<void> => {
    const cuisines = await this.restaurantsService.listPublicCuisines();

    res.status(200).json({
      success: true,
      message: "Cuisines retrieved successfully",
      data: { cuisines },
    });
  };

  listRestaurants = async (_req: Request, res: Response): Promise<void> => {
    const { items, pagination } = await this.restaurantsService.listPublic(validatedQuery(res));

    res.status(200).json({
      success: true,
      message: "Restaurants retrieved successfully",
      data: { restaurants: items, pagination },
    });
  };

  getRestaurant = async (_req: Request, res: Response): Promise<void> => {
    const restaurant = await this.restaurantsService.getPublicById(restaurantIdOf(res));

    res.status(200).json({
      success: true,
      message: "Restaurant details retrieved successfully",
      data: { restaurant },
    });
  };
}
