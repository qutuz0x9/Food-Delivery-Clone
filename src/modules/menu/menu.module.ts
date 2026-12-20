import { db } from "../../prisma/db.js";
import { restaurantsService } from "../restaurants/index.js";
import { MenuCategoryController } from "./controllers/category.controller.js";
import { MenuCategoriesRepository } from "./menu-categories.repository.js";
import { MenuCategoriesService } from "./menu-categories.service.js";
import { buildMenuCategoriesRouter } from "./routes/category.routes.js";

export const menuCategoriesRouter = buildMenuCategoriesRouter(
  new MenuCategoryController(new MenuCategoriesService(new MenuCategoriesRepository(db), restaurantsService)),
);
