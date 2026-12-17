import { Router, type RequestHandler } from "express";
import { validate } from "../../../middlewares/validate.js";
// Not through auth/index.js: it loads auth.module, which imports customers, and the cycle breaks the load order.
import { changePasswordSchema } from "../../auth/auth.validation.js";
import type { CustomerProfileController } from "../controllers/customer.controller.js";
import type { DeliveryAddressController } from "../controllers/delivery-address.controller.js";
import { updateCustomerProfileSchema } from "../customers.validation.js";
import {
  createDeliveryAddressSchema,
  deliveryAddressParamsSchema,
  updateDeliveryAddressSchema,
} from "../delivery-addresses.validation.js";

export const buildCustomerRouter = (
  controller: CustomerProfileController,
  updateProfileLimiter: RequestHandler,
  addressController: DeliveryAddressController,
  writeAddressLimiter: RequestHandler,
  changePasswordLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/me", controller.getMe);
  router.patch("/me", updateProfileLimiter, validate({ body: updateCustomerProfileSchema }), controller.updateMe);
  router.post(
    "/me/change-password",
    changePasswordLimiter,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  router.get("/me/addresses", addressController.list);
  router.post(
    "/me/addresses",
    writeAddressLimiter,
    validate({ body: createDeliveryAddressSchema }),
    addressController.createOne,
  );
  router.get("/me/addresses/:addressId", validate({ params: deliveryAddressParamsSchema }), addressController.getOne);
  router.patch(
    "/me/addresses/:addressId",
    writeAddressLimiter,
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
