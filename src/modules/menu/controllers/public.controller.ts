import type { Request, Response } from "express";
import type { PublicMenuService } from "../public-menu.service.js";
import type {
  PublicMenuItemParams,
  PublicRestaurantMenuParams,
  SearchMenuItemsQuery,
} from "../public-menu.validation.js";

const restaurantIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: PublicRestaurantMenuParams }).params.restaurantId;

const menuItemIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: PublicMenuItemParams }).params.menuItemId;

const searchQueryOf = (res: Response): SearchMenuItemsQuery =>
  (res.locals["validated"] as { query: SearchMenuItemsQuery }).query;

export class PublicMenuController {
  private readonly publicMenuService: PublicMenuService;

  constructor(publicMenuService: PublicMenuService) {
    this.publicMenuService = publicMenuService;
  }

  getRestaurantMenu = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.publicMenuService.getRestaurantMenu(restaurantIdOf(res));

    res.status(200).json({
      success: true,
      message: "Restaurant menu retrieved successfully",
      data,
    });
  };

  searchMenuItems = async (_req: Request, res: Response): Promise<void> => {
    const { items, pagination } = await this.publicMenuService.searchMenuItems(searchQueryOf(res));

    res.status(200).json({
      success: true,
      message: "Food items retrieved successfully",
      data: { items, pagination },
    });
  };

  getMenuItem = async (_req: Request, res: Response): Promise<void> => {
    const menuItem = await this.publicMenuService.getMenuItem(menuItemIdOf(res));

    res.status(200).json({
      success: true,
      message: "Food item details retrieved successfully",
      data: { menuItem },
    });
  };
}
