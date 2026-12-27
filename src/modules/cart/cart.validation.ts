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
  .default(null)
  .transform((value) => value || null);

const option = z.object({ optionGroupId: id("Option group id"), optionValueId: id("Option value id") });

export const addCartItemSchema = z.object({
  menuItemId: id("Menu item id"),
  quantity: z
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(MAX_QUANTITY_PER_LINE, `Quantity must be at most ${MAX_QUANTITY_PER_LINE}`)
    .default(1),
  specialInstructions,
  options: z
    .array(option, "Options must be a list")
    .max(MAX_OPTIONS, `Send at most ${MAX_OPTIONS} options`)
    .refine(
      (options) => new Set(options.map((chosen) => chosen.optionValueId)).size === options.length,
      "Each option can be chosen once",
    )
    .default([]),
  replaceCart: z.boolean("replaceCart must be true or false").default(false),
});
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
