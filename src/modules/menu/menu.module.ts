import { db } from "../../prisma/db.js";
import { restaurantsService } from "../restaurants/index.js";
import { MenuCategoryController } from "./controllers/category.controller.js";
import { MenuItemController } from "./controllers/item.controller.js";
import { MenuCategoriesRepository } from "./menu-categories.repository.js";
import { MenuCategoriesService } from "./menu-categories.service.js";
import { MenuItemsRepository } from "./menu-items.repository.js";
import { MenuItemsService } from "./menu-items.service.js";
import { buildMenuCategoriesRouter } from "./routes/category.routes.js";
import { buildMenuItemsRouter } from "./routes/item.routes.js";

const categoriesRepository = new MenuCategoriesRepository(db);

export const menuCategoriesRouter = buildMenuCategoriesRouter(
  new MenuCategoryController(new MenuCategoriesService(categoriesRepository, restaurantsService)),
);

export const menuItemsRouter = buildMenuItemsRouter(
  new MenuItemController(
    new MenuItemsService(db, new MenuItemsRepository(db), categoriesRepository, restaurantsService),
  ),
);
