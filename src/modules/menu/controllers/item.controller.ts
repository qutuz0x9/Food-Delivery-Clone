import type { Request, Response } from "express";
import type { MenuItemsService } from "../menu-items.service.js";
import type {
  CreateMenuItemInput,
  ListMenuItemsQuery,
  MenuItemAvailabilityInput,
  MenuItemParams,
  UpdateMenuItemInput,
} from "../menu-items.validation.js";

const validated = (res: Response) => res.locals["validated"] as { params: MenuItemParams; query: ListMenuItemsQuery };

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A menu item route ran without authenticate before it");
  return req.auth.userId;
};

export class MenuItemController {
  private readonly itemsService: MenuItemsService;

  constructor(itemsService: MenuItemsService) {
    this.itemsService = itemsService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    const page = await this.itemsService.list(userIdOf(req), validated(res).query);

    res.status(200).json({ success: true, message: "Menu items retrieved successfully", data: page });
  };

  createOne = async (req: Request, res: Response): Promise<void> => {
    const item = await this.itemsService.createOne(userIdOf(req), req.body as CreateMenuItemInput);

    res.status(201).json({ success: true, message: "Menu item created successfully", data: { item } });
  };

  getOne = async (req: Request, res: Response): Promise<void> => {
    const item = await this.itemsService.getOne(userIdOf(req), validated(res).params.itemId);

    res.status(200).json({ success: true, message: "Menu item retrieved successfully", data: { item } });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    const item = await this.itemsService.updateOne(
      userIdOf(req),
      validated(res).params.itemId,
      req.body as UpdateMenuItemInput,
    );

    res.status(200).json({ success: true, message: "Menu item updated successfully", data: { item } });
  };

  deleteOne = async (req: Request, res: Response): Promise<void> => {
    await this.itemsService.deleteOne(userIdOf(req), validated(res).params.itemId);

    res.status(200).json({ success: true, message: "Menu item deleted successfully", data: null });
  };

  updateAvailability = async (req: Request, res: Response): Promise<void> => {
    const availability = await this.itemsService.setAvailability(
      userIdOf(req),
      validated(res).params.itemId,
      req.body as MenuItemAvailabilityInput,
    );

    res.status(200).json({ success: true, message: "Availability updated successfully", data: availability });
  };
}
