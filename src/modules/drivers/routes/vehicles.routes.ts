import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { DriverVehiclesController } from "../controllers/vehicles.controller.js";
import { updateVehicleSchema, vehicleParamsSchema, vehicleSchema } from "../drivers.validation.js";

export const buildDriverVehiclesRouter = (
  controller: DriverVehiclesController,
  writeLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/vehicles", controller.list);
  router.post("/vehicles", writeLimiter, validate({ body: vehicleSchema }), controller.create);
  router.patch(
    "/vehicles/:vehicleId",
    writeLimiter,
    validate({ params: vehicleParamsSchema, body: updateVehicleSchema }),
    controller.update,
  );
  return router;
};
