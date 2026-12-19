import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER, E164_PHONE } from "../customers/customers.validation.js";

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`)
    .refine((name) => !CONTROL_OR_FORMAT_CHARACTER.test(name), `${label} contains invisible characters`);

export const updateAdminProfileSchema = z
  .object({
    firstName: personName("First name").optional(),
    lastName: personName("Last name").optional(),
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
    profileImageUrl: z
      .string()
      .trim()
      .max(2048, "Profile image URL must be at most 2048 characters")
      .pipe(z.httpUrl("Profile image URL must be an http or https URL"))
      .nullable()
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
export type UpdateAdminProfileInput = z.infer<typeof updateAdminProfileSchema>;
