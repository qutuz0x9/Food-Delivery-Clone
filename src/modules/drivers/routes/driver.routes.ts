import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
// Not through auth/index.js: it loads auth.module, which imports drivers, and the cycle breaks the load order.
import { changePasswordSchema } from "../../auth/auth.validation.js";
import type { DriverProfileController } from "../controllers/driver.controller.js";
import { updateDriverProfileSchema } from "../drivers.validation.js";

export const buildDriverRouter = (
  controller: DriverProfileController,
  updateProfileLimiter: RequestHandler,
  changePasswordLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/profile", controller.getProfile);
  router.patch("/profile", updateProfileLimiter, validate({ body: updateDriverProfileSchema }), controller.updateProfile);
  router.post(
    "/profile/change-password",
    changePasswordLimiter,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  return router;
};
