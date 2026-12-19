import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
// Not through auth/index.js: it loads auth.module, which imports admins, and the cycle breaks the load order.
import { changePasswordSchema } from "../../auth/auth.validation.js";
import { updateAdminProfileSchema } from "../admins.validation.js";
import type { AdminProfileController } from "../controllers/admin.controller.js";

// Mounted at /admin/me behind authenticate and requireRole(Admin).
export const buildAdminRouter = (
  controller: AdminProfileController,
  updateProfileLimiter: RequestHandler,
  changePasswordLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/", controller.getProfile);
  router.patch("/", updateProfileLimiter, validate({ body: updateAdminProfileSchema }), controller.updateProfile);
  router.post(
    "/change-password",
    changePasswordLimiter,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  return router;
};
