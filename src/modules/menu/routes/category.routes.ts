import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import type { MenuCategoryController } from "../controllers/category.controller.js";
import {
  createMenuCategorySchema,
  menuCategoryParamsSchema,
  updateMenuCategorySchema,
} from "../menu-categories.validation.js";

// Mounted at /restaurants/me/categories behind authenticate and requireRole(Restaurant).
export const buildMenuCategoriesRouter = (controller: MenuCategoryController): Router => {
  const router = Router();
  router.get("/", controller.list);
  router.post("/", validate({ body: createMenuCategorySchema }), controller.createOne);
  router.get("/:categoryId", validate({ params: menuCategoryParamsSchema }), controller.getOne);
  router.patch(
    "/:categoryId",
    validate({ params: menuCategoryParamsSchema, body: updateMenuCategorySchema }),
    controller.updateOne,
  );
  router.delete("/:categoryId", validate({ params: menuCategoryParamsSchema }), controller.deleteOne);
  return router;
};
