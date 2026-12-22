import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { PublicMenuController } from "../controllers/public.controller.js";
import {
  publicMenuItemParamsSchema,
  publicRestaurantMenuParamsSchema,
  searchMenuItemsQuerySchema,
} from "../public-menu.validation.js";

export const buildPublicRestaurantMenuRouter = (controller: PublicMenuController): Router => {
  const router = Router({ mergeParams: true });
  router.get("/", validate({ params: publicRestaurantMenuParamsSchema }), controller.getRestaurantMenu);
  return router;
};

export const buildPublicMenuItemsRouter = (controller: PublicMenuController): Router => {
  const router = Router();
  router.get("/", validate({ query: searchMenuItemsQuerySchema }), controller.searchMenuItems);
  router.get("/:menuItemId", validate({ params: publicMenuItemParamsSchema }), controller.getMenuItem);
  return router;
};
