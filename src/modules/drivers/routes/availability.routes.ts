import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { DriverAvailabilityController } from "../controllers/availability.controller.js";
import { recordLocationSchema, updateAvailabilitySchema } from "../drivers.validation.js";

export const buildDriverAvailabilityRouter = (controller: DriverAvailabilityController, locationLimiter: RequestHandler): Router => {
  const router = Router();
  router.get("/availability", controller.getAvailability);
  router.patch("/availability", validate({ body: updateAvailabilitySchema }), controller.updateAvailability);
  router.post("/location", locationLimiter, validate({ body: recordLocationSchema }), controller.recordLocation);
  return router;
};
