import { Router, type RequestHandler } from "express";
import { uploadImage } from "../../../middlewares/upload-image.js";
import { validate } from "../../../middlewares/validate.js";
import type { MenuItemImageController } from "../controllers/image.controller.js";
import { addMenuItemImageSchema, menuItemImageParamsSchema, menuItemParamsSchema } from "../menu-items.validation.js";

const MAX_IMAGE_MEGABYTES = 5;

// Mounted at /restaurants/me/menu-items/:itemId/images behind authenticate and requireRole(Restaurant).
export const buildMenuItemImagesRouter = (
  controller: MenuItemImageController,
  uploadLimiter: RequestHandler,
): Router => {
  const router = Router({ mergeParams: true });
  router.post(
    "/",
    uploadLimiter,
    uploadImage({ field: "image", maxMegabytes: MAX_IMAGE_MEGABYTES }),
    validate({ params: menuItemParamsSchema, body: addMenuItemImageSchema }),
    controller.addOne,
  );
  router.delete("/:imageId", validate({ params: menuItemImageParamsSchema }), controller.removeOne);
  return router;
};
