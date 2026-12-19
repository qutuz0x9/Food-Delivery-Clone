import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { AdminRestaurantsController } from "../controllers/admin.controller.js";
import { adminRestaurantListQuerySchema, restaurantParamsSchema } from "../restaurants.validation.js";

// Mounted at /admin/restaurants behind authenticate and requireRole(Admin).
export const buildAdminRestaurantsRouter = (controller: AdminRestaurantsController): Router => {
  const router = Router();
  router.get("/", validate({ query: adminRestaurantListQuerySchema }), controller.list);
  router.get("/:restaurantId", validate({ params: restaurantParamsSchema }), controller.getOne);
  router.post("/:restaurantId/approve", validate({ params: restaurantParamsSchema }), controller.approve);
  router.post("/:restaurantId/reject", validate({ params: restaurantParamsSchema }), controller.reject);
  return router;
};
