import { db } from "../../prisma/db.js";
import { restaurantsService } from "../restaurants/index.js";
import { MenuCategoryController } from "./controllers/category.controller.js";
import { MenuItemController } from "./controllers/item.controller.js";
import { MenuOptionController } from "./controllers/option.controller.js";
import { MenuCategoriesRepository } from "./menu-categories.repository.js";
import { MenuCategoriesService } from "./menu-categories.service.js";
import { MenuItemsRepository } from "./menu-items.repository.js";
import { MenuItemsService } from "./menu-items.service.js";
import { MenuOptionsRepository } from "./menu-options.repository.js";
import { MenuOptionsService } from "./menu-options.service.js";
import { buildMenuCategoriesRouter } from "./routes/category.routes.js";
import { buildMenuItemsRouter } from "./routes/item.routes.js";
import { buildMenuOptionsRouter } from "./routes/option.routes.js";

const categoriesRepository = new MenuCategoriesRepository(db);
const itemsRepository = new MenuItemsRepository(db);

export const menuCategoriesRouter = buildMenuCategoriesRouter(
  new MenuCategoryController(new MenuCategoriesService(categoriesRepository, restaurantsService)),
);

export const menuItemsRouter = buildMenuItemsRouter(
  new MenuItemController(
    new MenuItemsService(db, itemsRepository, categoriesRepository, restaurantsService),
  ),
);

export const menuOptionsRouter = buildMenuOptionsRouter(
  new MenuOptionController(
    new MenuOptionsService(db, new MenuOptionsRepository(db), itemsRepository, restaurantsService),
  ),
);
