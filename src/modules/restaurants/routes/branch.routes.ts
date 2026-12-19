import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { RestaurantBranchController } from "../controllers/branch.controller.js";
import {
  branchAvailabilitySchema,
  branchParamsSchema,
  createBranchSchema,
  updateBranchSchema,
} from "../restaurant-branches.validation.js";

// Mounted at /restaurants/me/branches behind authenticate and requireRole(Restaurant).
export const buildRestaurantBranchesRouter = (controller: RestaurantBranchController): Router => {
  const router = Router();
  router.get("/", controller.list);
  router.post("/", validate({ body: createBranchSchema }), controller.createOne);
  router.get("/:branchId", validate({ params: branchParamsSchema }), controller.getOne);
  router.patch("/:branchId", validate({ params: branchParamsSchema, body: updateBranchSchema }), controller.updateOne);
  router.patch(
    "/:branchId/availability",
    validate({ params: branchParamsSchema, body: branchAvailabilitySchema }),
    controller.updateAvailability,
  );
  return router;
};
