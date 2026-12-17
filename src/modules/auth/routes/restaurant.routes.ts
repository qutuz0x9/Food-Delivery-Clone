import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import { loginRestaurantSchema, registerRestaurantSchema } from "../auth.validation.js";
import type { RestaurantAuthController } from "../controllers/restaurant.controller.js";

// Mounted at /restaurants/auth. The limiter runs before validation, so malformed attempts count too.
export const buildRestaurantAuthRouter = (
  controller: RestaurantAuthController,
  loginLimiter: RequestHandler,
  registerLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.post("/register", registerLimiter, validate({ body: registerRestaurantSchema }), controller.register);
  router.post("/login", loginLimiter, validate({ body: loginRestaurantSchema }), controller.login);
  router.post("/refresh", controller.refresh);
  router.post("/logout", controller.logout);
  return router;
};
