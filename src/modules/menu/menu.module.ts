import type { Request } from "express";
import { publicFileStorage } from "../../common/storage/public-file-storage.js";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { restaurantsService } from "../restaurants/index.js";
import { MenuCategoryController } from "./controllers/category.controller.js";
import { MenuItemImageController } from "./controllers/image.controller.js";
import { MenuItemController } from "./controllers/item.controller.js";
import { MenuOptionController } from "./controllers/option.controller.js";
import { PublicMenuController } from "./controllers/public.controller.js";
import { MenuCategoriesRepository } from "./menu-categories.repository.js";
import { MenuCategoriesService } from "./menu-categories.service.js";
import { MenuItemImagesService } from "./menu-item-images.service.js";
import { MenuItemsRepository } from "./menu-items.repository.js";
import { MenuItemsService } from "./menu-items.service.js";
import { MenuOptionsRepository } from "./menu-options.repository.js";
import { MenuOptionsService } from "./menu-options.service.js";
import { PublicMenuRepository } from "./public-menu.repository.js";
import { PublicMenuService } from "./public-menu.service.js";
import { buildMenuCategoriesRouter } from "./routes/category.routes.js";
import { buildMenuItemImagesRouter } from "./routes/image.routes.js";
import { buildMenuItemsRouter } from "./routes/item.routes.js";
import { buildMenuOptionsRouter } from "./routes/option.routes.js";
import { buildPublicMenuItemsRouter, buildPublicRestaurantMenuRouter } from "./routes/public.routes.js";

const categoriesRepository = new MenuCategoriesRepository(db);
const itemsRepository = new MenuItemsRepository(db);
export const publicMenuService = new PublicMenuService(new PublicMenuRepository(db), itemsRepository);
const publicMenuController = new PublicMenuController(publicMenuService);

export const menuCategoriesRouter = buildMenuCategoriesRouter(
  new MenuCategoryController(new MenuCategoriesService(categoriesRepository, restaurantsService)),
);

export const menuItemsRouter = buildMenuItemsRouter(
  new MenuItemController(
    new MenuItemsService(db, itemsRepository, categoriesRepository, restaurantsService, publicFileStorage),
  ),
);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const uploadImageLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  keyOf: (req: Request): string => req.auth?.userId ?? "unauthenticated",
});

export const menuItemImagesRouter = buildMenuItemImagesRouter(
  new MenuItemImageController(new MenuItemImagesService(db, itemsRepository, restaurantsService, publicFileStorage)),
  uploadImageLimiter,
);

export const menuOptionsRouter = buildMenuOptionsRouter(
  new MenuOptionController(
    new MenuOptionsService(db, new MenuOptionsRepository(db), itemsRepository, restaurantsService),
  ),
);

export const publicRestaurantMenuRouter = buildPublicRestaurantMenuRouter(publicMenuController);
export const publicMenuItemsRouter = buildPublicMenuItemsRouter(publicMenuController);
