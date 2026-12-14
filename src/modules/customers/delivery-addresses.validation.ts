import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER, E164_PHONE } from "./customers.validation.js";

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`)
    .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), `${label} contains invisible characters`);

const coordinate = (label: string, limit: number) =>
  z
    .number(`${label} must be a number`)
    .min(-limit, `${label} must be between -${limit} and ${limit}`)
    .max(limit, `${label} must be between -${limit} and ${limit}`);

export const deliveryAddressFields = {
  label: text("Label", 50),
  recipientName: text("Recipient name", 100),
  phoneNumber: z
    .string("Phone number must be a string")
    .trim()
    .regex(E164_PHONE, "Phone number must be in E.164 format, e.g. +201234567890"),
  streetAddress: text("Street address", 255),
  cityId: z.uuid("City id must be a valid UUID"),
  state: text("State", 100).nullable(),
  postalCode: text("Postal code", 20).nullable(),
  latitude: coordinate("Latitude", 90),
  longitude: coordinate("Longitude", 180),
  isDefault: z.boolean("isDefault must be true or false"),
};

export const deliveryAddressParamsSchema = z.object({
  addressId: z.uuid("Address id must be a valid UUID"),
});
export type DeliveryAddressParams = z.infer<typeof deliveryAddressParamsSchema>;

export const createDeliveryAddressSchema = z.object({
  ...deliveryAddressFields,
  state: deliveryAddressFields.state.default(null),
  postalCode: deliveryAddressFields.postalCode.default(null),
  isDefault: deliveryAddressFields.isDefault.default(false),
});
export type CreateDeliveryAddressInput = z.infer<typeof createDeliveryAddressSchema>;

export const updateDeliveryAddressSchema = z
  .object(deliveryAddressFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateDeliveryAddressInput = z.infer<typeof updateDeliveryAddressSchema>;
