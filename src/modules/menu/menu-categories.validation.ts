import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";

const name = z
  .string("Name must be a string")
  .trim()
  .min(1, "Name is required")
  .max(100, "Name must be at most 100 characters")
  .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), "Name contains invisible characters");

const displayOrder = z.int32("Display order must be a whole number").nullable();

export const menuCategoryParamsSchema = z.object({
  categoryId: z.uuid("Category id must be a valid UUID"),
});
export type MenuCategoryParams = z.infer<typeof menuCategoryParamsSchema>;

export const createMenuCategorySchema = z.object({
  name,
  displayOrder: displayOrder.optional(),
  isActive: z.boolean("isActive must be true or false").optional(),
});
export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;

export const updateMenuCategorySchema = createMenuCategorySchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateMenuCategoryInput = z.infer<typeof updateMenuCategorySchema>;
