import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { AdminDriversController } from "../controllers/admin.controller.js";
import { driverParamsSchema, updateDriverStatusSchema } from "../drivers.validation.js";

// Mounted at /admin/drivers behind authenticate and requireRole(Admin).
export const buildAdminDriversRouter = (controller: AdminDriversController): Router => {
  const router = Router();
  router.patch(
    "/:driverId/status",
    validate({ params: driverParamsSchema, body: updateDriverStatusSchema }),
    controller.updateStatus,
  );
  return router;
};
