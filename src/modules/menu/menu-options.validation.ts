import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";
import { SELECTION_MESSAGES } from "./menu.errors.js";

// The same bound as a base price, Numeric(10, 2); an adjustment may be negative.
const MAX_ADJUSTMENT = 99_999_999.99;

const name = (label: string) =>
  z
    .string(`${label} must be a string`)
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`)
    .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), `${label} contains invisible characters`);

const priceAdjustment = z
  .number("Price adjustment must be a number")
  .min(-MAX_ADJUSTMENT, `Price adjustment must be at least -${MAX_ADJUSTMENT}`)
  .max(MAX_ADJUSTMENT, `Price adjustment must be at most ${MAX_ADJUSTMENT}`)
  // Not multipleOf(0.01): 19.99 / 0.01 isn't a whole number in floating point.
  .refine((value) => Math.round(value * 100) / 100 === value, "Price adjustment can have at most 2 decimal places");

const displayOrder = z.int32("Display order must be a whole number").min(0, "Display order can't be negative").nullable();
const minSelection = z.int32("minSelection must be a whole number").min(0, "minSelection can't be negative");
const maxSelection = z.int32("maxSelection must be a whole number").min(1, "maxSelection must be at least 1");
const isRequired = z.boolean("isRequired must be true or false");

const itemId = z.uuid("Item id must be a valid UUID");
const groupId = z.uuid("Group id must be a valid UUID");

export const itemOptionsParamsSchema = z.object({ itemId });
export const optionGroupParamsSchema = z.object({ itemId, groupId });
export const optionValueParamsSchema = z.object({ itemId, groupId, valueId: z.uuid("Value id must be a valid UUID") });
export type OptionGroupParams = z.infer<typeof optionGroupParamsSchema>;
export type OptionValueParams = z.infer<typeof optionValueParamsSchema>;

export const createOptionValueSchema = z.object({
  name: name("Name"),
  priceAdjustment: priceAdjustment.optional(),
  displayOrder: displayOrder.optional(),
});
export type CreateOptionValueInput = z.infer<typeof createOptionValueSchema>;

export const updateOptionValueSchema = createOptionValueSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateOptionValueInput = z.infer<typeof updateOptionValueSchema>;

export const createOptionGroupSchema = z
  .object({
    name: name("Name"),
    minSelection: minSelection.optional(),
    maxSelection: maxSelection.optional(),
    isRequired: isRequired.optional(),
    values: z
      .array(createOptionValueSchema, "Values must be a list")
      .refine(
        (values) => new Set(values.map((value) => value.name)).size === values.length,
        "Each option name must appear once",
      )
      .optional(),
  })
  .refine((group) => (group.maxSelection ?? 1) >= (group.minSelection ?? 0), {
    error: SELECTION_MESSAGES.range,
    path: ["maxSelection"],
  })
  .refine((group) => group.isRequired !== true || (group.minSelection ?? 0) >= 1, {
    error: SELECTION_MESSAGES.required,
    path: ["minSelection"],
  });
export type CreateOptionGroupInput = z.infer<typeof createOptionGroupSchema>;

export const updateOptionGroupSchema = z
  .object({
    name: name("Name").optional(),
    minSelection: minSelection.optional(),
    maxSelection: maxSelection.optional(),
    isRequired: isRequired.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update")
  .refine(
    (body) => body.minSelection === undefined || body.maxSelection === undefined || body.maxSelection >= body.minSelection,
    { error: SELECTION_MESSAGES.range, path: ["maxSelection"] },
  )
  .refine((body) => body.isRequired !== true || body.minSelection === undefined || body.minSelection >= 1, {
    error: SELECTION_MESSAGES.required,
    path: ["minSelection"],
  });
export type UpdateOptionGroupInput = z.infer<typeof updateOptionGroupSchema>;
