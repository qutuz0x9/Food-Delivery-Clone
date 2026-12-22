import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { PublicRestaurantsController } from "../controllers/public.controller.js";
import { publicRestaurantListQuerySchema, restaurantParamsSchema } from "../restaurants.validation.js";

export const buildCuisinesRouter = (controller: PublicRestaurantsController): Router => {
  const router = Router();
  router.get("/", controller.listCuisines);
  return router;
};

export const buildPublicRestaurantsRouter = (controller: PublicRestaurantsController): Router => {
  const router = Router();
  router.get("/", validate({ query: publicRestaurantListQuerySchema }), controller.listRestaurants);
  router.get("/:restaurantId", validate({ params: restaurantParamsSchema }), controller.getRestaurant);
  return router;
};
