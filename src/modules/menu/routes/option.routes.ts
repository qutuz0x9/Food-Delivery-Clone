import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { MenuOptionController } from "../controllers/option.controller.js";
import {
  createOptionGroupSchema,
  createOptionValueSchema,
  itemOptionsParamsSchema,
  optionGroupParamsSchema,
  optionValueParamsSchema,
  updateOptionGroupSchema,
  updateOptionValueSchema,
} from "../menu-options.validation.js";

// Mounted at /restaurants/me/menu-items/:itemId/options behind authenticate and requireRole(Restaurant).
export const buildMenuOptionsRouter = (controller: MenuOptionController): Router => {
  const router = Router({ mergeParams: true });
  router.get("/", validate({ params: itemOptionsParamsSchema }), controller.listGroups);
  router.post("/", validate({ params: itemOptionsParamsSchema, body: createOptionGroupSchema }), controller.createGroup);
  router.patch("/:groupId", validate({ params: optionGroupParamsSchema, body: updateOptionGroupSchema }), controller.updateGroup);
  router.delete("/:groupId", validate({ params: optionGroupParamsSchema }), controller.deleteGroup);
  router.post(
    "/:groupId/values",
    validate({ params: optionGroupParamsSchema, body: createOptionValueSchema }),
    controller.createValue,
  );
  router.patch(
    "/:groupId/values/:valueId",
    validate({ params: optionValueParamsSchema, body: updateOptionValueSchema }),
    controller.updateValue,
  );
  router.delete("/:groupId/values/:valueId", validate({ params: optionValueParamsSchema }), controller.deleteValue);
  return router;
};
