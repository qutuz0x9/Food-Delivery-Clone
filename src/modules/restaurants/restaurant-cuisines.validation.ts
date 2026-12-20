import { z } from "zod";
import { plainText } from "./restaurants.validation.js";

export const cuisineParamsSchema = z.object({
  cuisineId: z.uuid("Cuisine id must be a valid UUID"),
});
export type CuisineParams = z.infer<typeof cuisineParamsSchema>;

export const createCuisineSchema = z.object({
  name: plainText("Name", 150),
  isActive: z.boolean("isActive must be true or false").optional(),
});
export type CreateCuisineInput = z.infer<typeof createCuisineSchema>;

export const updateCuisineSchema = createCuisineSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateCuisineInput = z.infer<typeof updateCuisineSchema>;
