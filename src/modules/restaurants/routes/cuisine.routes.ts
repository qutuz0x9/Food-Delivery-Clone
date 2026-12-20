import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { RestaurantCuisineController } from "../controllers/cuisine.controller.js";
import { createCuisineSchema, cuisineParamsSchema, updateCuisineSchema } from "../restaurant-cuisines.validation.js";

// Mounted at /restaurants/me/cuisines behind authenticate and requireRole(Restaurant).
export const buildRestaurantCuisinesRouter = (controller: RestaurantCuisineController): Router => {
  const router = Router();
  router.get("/", controller.list);
  router.post("/", validate({ body: createCuisineSchema }), controller.createOne);
  router.patch("/:cuisineId", validate({ params: cuisineParamsSchema, body: updateCuisineSchema }), controller.updateOne);
  router.delete("/:cuisineId", validate({ params: cuisineParamsSchema }), controller.deleteOne);
  return router;
};
