import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { MenuItemController } from "../controllers/item.controller.js";
import {
  createMenuItemSchema,
  listMenuItemsQuerySchema,
  menuItemAvailabilitySchema,
  menuItemParamsSchema,
  updateMenuItemSchema,
} from "../menu-items.validation.js";

// Mounted at /restaurants/me/menu-items behind authenticate and requireRole(Restaurant).
export const buildMenuItemsRouter = (controller: MenuItemController): Router => {
  const router = Router();
  router.get("/", validate({ query: listMenuItemsQuerySchema }), controller.list);
  router.post("/", validate({ body: createMenuItemSchema }), controller.createOne);
  router.get("/:itemId", validate({ params: menuItemParamsSchema }), controller.getOne);
  router.patch("/:itemId", validate({ params: menuItemParamsSchema, body: updateMenuItemSchema }), controller.updateOne);
  router.delete("/:itemId", validate({ params: menuItemParamsSchema }), controller.deleteOne);
  router.patch(
    "/:itemId/availability",
    validate({ params: menuItemParamsSchema, body: menuItemAvailabilitySchema }),
    controller.updateAvailability,
  );
  return router;
};
