import type { Request, Response } from "express";
import type { MenuItemImagesService } from "../menu-item-images.service.js";
import type { AddMenuItemImageInput, MenuItemImageParams } from "../menu-items.validation.js";

const paramsOf = (res: Response) => (res.locals["validated"] as { params: MenuItemImageParams }).params;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A menu item image route ran without authenticate before it");
  return req.auth.userId;
};

export class MenuItemImageController {
  private readonly imagesService: MenuItemImagesService;

  constructor(imagesService: MenuItemImagesService) {
    this.imagesService = imagesService;
  }

  addOne = async (req: Request, res: Response): Promise<void> => {
    if (!req.image) throw new Error("addOne ran without uploadImage before it");
    const { displayOrder } = req.body as AddMenuItemImageInput;
    const image = await this.imagesService.addImage(userIdOf(req), paramsOf(res).itemId, req.image, displayOrder);

    res.status(201).json({ success: true, message: "Image added successfully", data: { image } });
  };

  removeOne = async (req: Request, res: Response): Promise<void> => {
    const { itemId, imageId } = paramsOf(res);
    await this.imagesService.removeImage(userIdOf(req), itemId, imageId);

    res.status(200).json({ success: true, message: "Image removed successfully", data: null });
  };
}
