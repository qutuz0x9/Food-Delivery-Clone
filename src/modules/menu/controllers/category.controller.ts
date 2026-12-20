import type { Request, Response } from "express";
import type { MenuCategoriesService } from "../menu-categories.service.js";
import type {
  CreateMenuCategoryInput,
  MenuCategoryParams,
  UpdateMenuCategoryInput,
} from "../menu-categories.validation.js";

const categoryIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: MenuCategoryParams }).params.categoryId;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A menu category route ran without authenticate before it");
  return req.auth.userId;
};

export class MenuCategoryController {
  private readonly categoriesService: MenuCategoriesService;

  constructor(categoriesService: MenuCategoriesService) {
    this.categoriesService = categoriesService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    const categories = await this.categoriesService.list(userIdOf(req));

    res.status(200).json({ success: true, message: "Menu categories retrieved successfully", data: { categories } });
  };

  createOne = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoriesService.createOne(userIdOf(req), req.body as CreateMenuCategoryInput);

    res.status(201).json({ success: true, message: "Menu category created successfully", data: { category } });
  };

  getOne = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoriesService.getOne(userIdOf(req), categoryIdOf(res));

    res.status(200).json({ success: true, message: "Menu category retrieved successfully", data: { category } });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoriesService.updateOne(
      userIdOf(req),
      categoryIdOf(res),
      req.body as UpdateMenuCategoryInput,
    );

    res.status(200).json({ success: true, message: "Menu category updated successfully", data: { category } });
  };

  deleteOne = async (req: Request, res: Response): Promise<void> => {
    await this.categoriesService.deleteOne(userIdOf(req), categoryIdOf(res));

    res.status(200).json({ success: true, message: "Menu category deleted successfully", data: null });
  };
}
