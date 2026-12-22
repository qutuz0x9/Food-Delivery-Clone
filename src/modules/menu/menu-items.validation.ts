import { z } from "zod";
import { paginationQuerySchema } from "../../common/pagination.js";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";

// menu_items.base_price is Numeric(10, 2).
const MAX_PRICE = 99_999_999.99;

const text = (label: string, max: number) =>
  z
    .string(`${label} must be a string`)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`)
    .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), `${label} contains invisible characters`);

const price = z
  .number("Base price must be a number")
  .min(0, "Base price can't be negative")
  .max(MAX_PRICE, `Base price must be at most ${MAX_PRICE}`)
  // Not multipleOf(0.01): 19.99 / 0.01 isn't a whole number in floating point.
  .refine((value) => Math.round(value * 100) / 100 === value, "Base price can have at most 2 decimal places");

const preparationTime = z.int32("Preparation time must be a whole number of minutes").min(0, "Preparation time can't be negative");

const booleanText = (label: string) =>
  z.enum(["true", "false"], `${label} must be true or false`).transform((value) => value === "true");

export const menuItemParamsSchema = z.object({
  itemId: z.uuid("Item id must be a valid UUID"),
});
export type MenuItemParams = z.infer<typeof menuItemParamsSchema>;

export const menuItemImageParamsSchema = menuItemParamsSchema.extend({
  imageId: z.uuid("Image id must be a valid UUID"),
});
export type MenuItemImageParams = z.infer<typeof menuItemImageParamsSchema>;

const DISPLAY_ORDER_MESSAGE = "displayOrder must be a whole number from 0 to 1000";

export const addMenuItemImageSchema = z.object({
  // A multipart field is always text, and z.coerce would read an empty one as 0.
  displayOrder: z
    .string(DISPLAY_ORDER_MESSAGE)
    .regex(/^\d{1,4}$/, DISPLAY_ORDER_MESSAGE)
    .transform(Number)
    .refine((value) => value <= 1000, DISPLAY_ORDER_MESSAGE)
    .optional(),
});
export type AddMenuItemImageInput = z.infer<typeof addMenuItemImageSchema>;

export const listMenuItemsQuerySchema = paginationQuerySchema.extend({
  categoryId: z.uuid("Category id must be a valid UUID").optional(),
  search: z.string("Search must be text").trim().min(1, "Search can't be empty").max(150, "Search must be at most 150 characters").optional(),
  isAvailable: booleanText("isAvailable").optional(),
  isActive: booleanText("isActive").optional(),
});
export type ListMenuItemsQuery = z.infer<typeof listMenuItemsQuerySchema>;

export const createMenuItemSchema = z.object({
  categoryId: z.uuid("Category id must be a valid UUID"),
  name: text("Name", 150),
  description: text("Description", 1000).nullable().optional(),
  basePrice: price,
  preparationTime: preparationTime.nullable().optional(),
  isAvailable: z.boolean("isAvailable must be true or false").optional(),
  isActive: z.boolean("isActive must be true or false").optional(),
});
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;

export const updateMenuItemSchema = createMenuItemSchema
  .omit({ isAvailable: true })
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;

export const menuItemAvailabilitySchema = z.object({
  isAvailable: z.boolean("isAvailable must be true or false"),
});
export type MenuItemAvailabilityInput = z.infer<typeof menuItemAvailabilitySchema>;
