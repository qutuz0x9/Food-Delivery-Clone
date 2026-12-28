import { Router, type RequestHandler } from "express";
import { validate } from "../../middlewares/validate.js";
import type { CartController } from "./cart.controller.js";
import { addCartItemSchema, cartItemParamsSchema, updateCartItemSchema } from "./cart.validation.js";

export const buildCartRouter = (
  controller: CartController,
  addItemLimiter: RequestHandler,
  changeLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.get("/", controller.getCart);
  router.delete("/", changeLimiter, controller.clearCart);
  router.post("/items", addItemLimiter, validate({ body: addCartItemSchema }), controller.addItem);
  router.patch(
    "/items/:itemId",
    changeLimiter,
    validate({ params: cartItemParamsSchema, body: updateCartItemSchema }),
    controller.updateItem,
  );
  router.delete("/items/:itemId", changeLimiter, validate({ params: cartItemParamsSchema }), controller.removeItem);
  return router;
};
