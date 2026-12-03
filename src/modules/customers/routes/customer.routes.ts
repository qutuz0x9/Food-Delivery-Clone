import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { CustomerProfileController } from "../controllers/customer.controller.js";
import { updateCustomerProfileSchema } from "../customers.validation.js";

export const buildCustomerRouter = (
  controller: CustomerProfileController,
  updateProfileLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/me", controller.getMe);
  router.patch("/me", updateProfileLimiter, validate({ body: updateCustomerProfileSchema }), controller.updateMe);
  return router;
};
