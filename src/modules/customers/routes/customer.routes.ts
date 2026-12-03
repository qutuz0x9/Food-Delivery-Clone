import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { CustomerProfileController } from "../controllers/customer.controller.js";
import type { DeliveryAddressController } from "../controllers/delivery-address.controller.js";
import { updateCustomerProfileSchema } from "../customers.validation.js";
import { deliveryAddressParamsSchema, updateDeliveryAddressSchema } from "../delivery-addresses.validation.js";

export const buildCustomerRouter = (
  controller: CustomerProfileController,
  updateProfileLimiter: RequestHandler,
  addressController: DeliveryAddressController,
): Router => {
  const router = Router();
  router.get("/me", controller.getMe);
  router.patch("/me", updateProfileLimiter, validate({ body: updateCustomerProfileSchema }), controller.updateMe);
  router.get("/me/addresses/:addressId", validate({ params: deliveryAddressParamsSchema }), addressController.getOne);
  router.patch(
    "/me/addresses/:addressId",
    validate({ params: deliveryAddressParamsSchema, body: updateDeliveryAddressSchema }),
    addressController.updateOne,
  );
  router.delete(
    "/me/addresses/:addressId",
    validate({ params: deliveryAddressParamsSchema }),
    addressController.deleteOne,
  );
  return router;
};
