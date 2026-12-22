import { Router, type RequestHandler } from "express";
import { uploadImage } from "../../../middlewares/upload-image.js";
import { validate } from "../../../middlewares/validate.js";
// Not through auth/index.js: it loads auth.module, which imports restaurants, and the cycle breaks the load order.
import { changePasswordSchema } from "../../auth/auth.validation.js";
import type { RestaurantProfileController } from "../controllers/restaurant.controller.js";
import { updateRestaurantProfileSchema } from "../restaurants.validation.js";

const MAX_LOGO_MEGABYTES = 2;

// Mounted at /restaurants/me behind authenticate and requireRole(Restaurant).
export const buildRestaurantRouter = (
  controller: RestaurantProfileController,
  updateProfileLimiter: RequestHandler,
  changePasswordLimiter: RequestHandler,
  uploadLogoLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/", controller.getProfile);
  router.patch("/", updateProfileLimiter, validate({ body: updateRestaurantProfileSchema }), controller.updateProfile);
  router.post(
    "/change-password",
    changePasswordLimiter,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  router.post(
    "/logo",
    uploadLogoLimiter,
    uploadImage({ field: "logo", maxMegabytes: MAX_LOGO_MEGABYTES }),
    controller.uploadLogo,
  );
  return router;
};
