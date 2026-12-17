import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER, E164_PHONE } from "../customers/customers.validation.js";

export const plainText = (label: string, max: number) =>
  z
    .string(`${label} must be a string`)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`)
    .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), `${label} contains invisible characters`);

const coordinate = (label: string, limit: number) =>
  z
    .number(`${label} must be a number`)
    .min(-limit, `${label} must be between -${limit} and ${limit}`)
    .max(limit, `${label} must be between -${limit} and ${limit}`);

export const branchSchema = z.object({
  label: plainText("Label", 100),
  cityId: z.uuid("City id must be a valid UUID"),
  street: plainText("Street", 255),
  building: plainText("Building", 100).nullable().optional(),
  latitude: coordinate("Latitude", 90),
  longitude: coordinate("Longitude", 180),
});
export type BranchInput = z.infer<typeof branchSchema>;

// restaurants.minimum_order_amount and delivery_fee are Numeric(10, 2).
const MAX_AMOUNT = 99_999_999.99;

const amount = (label: string) =>
  z
    .number(`${label} must be a number`)
    .min(0, `${label} can't be negative`)
    .max(MAX_AMOUNT, `${label} must be at most ${MAX_AMOUNT}`)
    // Not multipleOf(0.01): 19.99 / 0.01 isn't a whole number in floating point.
    .refine((value) => Math.round(value * 100) / 100 === value, `${label} can have at most 2 decimal places`);

export const updateRestaurantProfileSchema = z
  .object({
    name: plainText("Name", 150).optional(),
    description: plainText("Description", 1000).nullable().optional(),
    email: z
      .string()
      .trim()
      .max(254, "Email must be at most 254 characters")
      .pipe(z.email("Invalid email address"))
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(E164_PHONE, "Phone number must be in E.164 format, e.g. +201234567890")
      .optional(),
    minimumOrderAmount: amount("Minimum order amount").optional(),
    deliveryFee: amount("Delivery fee").optional(),
    estimatedDeliveryTime: z
      .int32("Estimated delivery time must be a whole number of minutes")
      .min(0, "Estimated delivery time can't be negative")
      .optional(),
    currentPassword: z
      .string()
      .min(1, "Current password is required")
      .max(128, "Current password must be at most 128 characters")
      .optional(),
  })
  .refine(
    ({ currentPassword: _currentPassword, ...fields }) => Object.keys(fields).length > 0,
    "Send at least one field to update",
  )
  .refine(
    (body) => (body.email === undefined && body.phoneNumber === undefined) || body.currentPassword !== undefined,
    { error: "Current password is required to change the email or phone number", path: ["currentPassword"] },
  );
export type UpdateRestaurantProfileInput = z.infer<typeof updateRestaurantProfileSchema>;
