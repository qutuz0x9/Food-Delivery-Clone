import { z } from "zod";
import { GENDERS } from "./customers.types.js";

export const E164_PHONE = /^\+[1-9]\d{7,14}$/;

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

export const CONTROL_OR_FORMAT_CHARACTER = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`)
    .refine((name) => !CONTROL_OR_FORMAT_CHARACTER.test(name), `${label} contains invisible characters`);

export const updateCustomerProfileSchema = z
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
    dateOfBirth: z.iso
      .date("Date of birth must be a real date in YYYY-MM-DD format")
      .refine((date) => date <= todayIsoDate(), "Date of birth can't be in the future")
      .nullable()
      .optional(),
    gender: z.enum(GENDERS, "Gender must be male or female").nullable().optional(),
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
export type UpdateCustomerProfileInput = z.infer<typeof updateCustomerProfileSchema>;
