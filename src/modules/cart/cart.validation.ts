import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";
import { MAX_QUANTITY_PER_LINE } from "./cart.errors.js";

const MAX_NOTE_LENGTH = 500;
const MAX_OPTIONS = 50;

// Lowercased because these are compared with ===, and the database returns lowercase ids.
const id = (label: string) => z.uuid(`${label} must be a valid UUID`).transform((value) => value.toLowerCase());

const specialInstructions = z
  .string("Special instructions must be a string")
  .trim()
  .max(MAX_NOTE_LENGTH, `Special instructions must be at most ${MAX_NOTE_LENGTH} characters`)
  .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), "Special instructions contain invisible characters")
  .nullable()
  .transform((value) => value || null);

const quantity = z
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(MAX_QUANTITY_PER_LINE, `Quantity must be at most ${MAX_QUANTITY_PER_LINE}`);

const option = z.object({ optionGroupId: id("Option group id"), optionValueId: id("Option value id") });

const options = z
  .array(option, "Options must be a list")
  .max(MAX_OPTIONS, `Send at most ${MAX_OPTIONS} options`)
  .refine(
    (chosen) => new Set(chosen.map((entry) => entry.optionValueId)).size === chosen.length,
    "Each option can be chosen once",
  );

export const addCartItemSchema = z.object({
  menuItemId: id("Menu item id"),
  quantity: quantity.default(1),
  specialInstructions: specialInstructions.default(null),
  options: options.default([]),
  replaceCart: z.boolean("replaceCart must be true or false").default(false),
});
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;

// No defaults here: a field that isn't sent must keep the line's current value.
export const updateCartItemSchema = z
  .object({
    quantity: quantity.optional(),
    specialInstructions: specialInstructions.optional(),
    options: options.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;

export const cartItemParamsSchema = z.object({ itemId: id("Item id") });
export type CartItemParams = z.infer<typeof cartItemParamsSchema>;
