import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import { loginDriverSchema, registerDriverSchema } from "../auth.validation.js";
import type { DriverAuthController } from "../controllers/driver.controller.js";

// The limiter runs before validation, so malformed attempts count too.
export const buildDriverAuthRouter = (
  controller: DriverAuthController,
  loginLimiter: RequestHandler,
  registerLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.post("/register/driver", registerLimiter, validate({ body: registerDriverSchema }), controller.register);
  router.post("/login/driver", loginLimiter, validate({ body: loginDriverSchema }), controller.login);
  router.post("/refresh/driver", controller.refresh);
  router.post("/logout/driver", controller.logout);
  return router;
};
