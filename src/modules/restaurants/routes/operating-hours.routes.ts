import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { BranchOperatingHoursController } from "../controllers/operating-hours.controller.js";
import { branchParamsSchema } from "../restaurant-branches.validation.js";
import {
  operatingHourParamsSchema,
  replaceOperatingHoursSchema,
  updateOperatingHourSchema,
} from "../restaurant-operating-hours.validation.js";

// Mounted at /restaurants/me/branches/:branchId/operating-hours behind authenticate and requireRole(Restaurant).
export const buildBranchOperatingHoursRouter = (controller: BranchOperatingHoursController): Router => {
  const router = Router({ mergeParams: true });
  router.get("/", validate({ params: branchParamsSchema }), controller.list);
  router.put("/", validate({ params: branchParamsSchema, body: replaceOperatingHoursSchema }), controller.replaceWeek);
  router.patch(
    "/:operatingHourId",
    validate({ params: operatingHourParamsSchema, body: updateOperatingHourSchema }),
    controller.updateOne,
  );
  return router;
};
