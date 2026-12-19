import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import type { AdminCitiesController } from "./admin.controller.js";
import { cityParamsSchema, createCitySchema, updateCitySchema } from "./cities.validation.js";

// Mounted at /admin/cities behind authenticate and requireRole(Admin).
export const buildAdminCitiesRouter = (controller: AdminCitiesController): Router => {
  const router = Router();
  router.get("/", controller.list);
  router.post("/", validate({ body: createCitySchema }), controller.create);
  router.patch("/:cityId", validate({ params: cityParamsSchema, body: updateCitySchema }), controller.update);
  return router;
};
