import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import { loginAdminSchema } from "../auth.validation.js";
import type { AdminAuthController } from "../controllers/admin.controller.js";

// No register route: an admin is created by another admin. The limiter runs before validation, so malformed attempts count too.
export const buildAdminAuthRouter = (controller: AdminAuthController, loginLimiter: RequestHandler): Router => {
  const router = Router();
  router.post("/login/admin", loginLimiter, validate({ body: loginAdminSchema }), controller.login);
  router.post("/refresh/admin", controller.refresh);
  router.post("/logout/admin", controller.logout);
  return router;
};
