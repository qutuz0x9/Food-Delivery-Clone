import { Router, type RequestHandler } from "express";
import { validate } from "../../middlewares/validate.js";
import type { CartController } from "./cart.controller.js";
import { addCartItemSchema } from "./cart.validation.js";

export const buildCartRouter = (controller: CartController, addItemLimiter: RequestHandler): Router => {
  const router = Router();
  router.get("/", controller.getCart);
  router.post("/items", addItemLimiter, validate({ body: addCartItemSchema }), controller.addItem);
  return router;
};
