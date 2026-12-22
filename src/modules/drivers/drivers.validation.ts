import { z } from "zod";
import { todayUtcDate } from "../../common/timestamps.js";
import { DOCUMENT_STATUSES, DRIVER_DOCUMENT_TYPES, DRIVER_STATUSES } from "./drivers.types.js";

const E164_PHONE = /^\+[1-9]\d{7,14}$/;

const CONTROL_OR_FORMAT_CHARACTER = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`)
    .refine((name) => !CONTROL_OR_FORMAT_CHARACTER.test(name), `${label} contains invisible characters`);

export const updateDriverProfileSchema = z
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
    dateOfBirth: z.iso
      .date("Date of birth must be a real date in YYYY-MM-DD format")
      .refine((date) => date <= todayUtcDate(), "Date of birth can't be in the future")
      .optional(),
    licenseNumber: z
      .string()
      .trim()
      .min(1, "Licence number is required")
      .max(50, "Licence number must be at most 50 characters")
      .optional(),
    licenseExpiryDate: z.iso.date("Licence expiry date must be a real date in YYYY-MM-DD format").optional(),
    workingCityId: z.uuid("Working city id must be a valid UUID").optional(),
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
export type UpdateDriverProfileInput = z.infer<typeof updateDriverProfileSchema>;

export const driverParamsSchema = z.object({
  driverId: z.uuid("Driver id must be a valid UUID"),
});
export type DriverParams = z.infer<typeof driverParamsSchema>;

export const updateDriverStatusSchema = z.object({
  status: z.enum([DRIVER_STATUSES.active, DRIVER_STATUSES.inactive], "Status must be active or inactive"),
});
export type UpdateDriverStatusInput = z.infer<typeof updateDriverStatusSchema>;

export const uploadDriverDocumentSchema = z.object({
  documentType: z.enum(
    DRIVER_DOCUMENT_TYPES,
    `Document type must be one of: ${Object.values(DRIVER_DOCUMENT_TYPES).join(", ")}`,
  ),
  expiryDate: z.iso
    .date("Expiry date must be a real date in YYYY-MM-DD format")
    .refine((date) => date >= todayUtcDate(), "The document has already expired")
    .optional(),
});
export type UploadDriverDocumentInput = z.infer<typeof uploadDriverDocumentSchema>;

export const driverDocumentParamsSchema = z.object({
  documentId: z.uuid("Document id must be a valid UUID"),
});
export type DriverDocumentParams = z.infer<typeof driverDocumentParamsSchema>;

export const adminDriverDocumentParamsSchema = driverParamsSchema.extend(driverDocumentParamsSchema.shape);
export type AdminDriverDocumentParams = z.infer<typeof adminDriverDocumentParamsSchema>;

export const reviewDriverDocumentSchema = z.object({
  status: z.enum(
    [DOCUMENT_STATUSES.verified, DOCUMENT_STATUSES.rejected, DOCUMENT_STATUSES.expired],
    "Status must be verified, rejected or expired",
  ),
});
export type ReviewDriverDocumentInput = z.infer<typeof reviewDriverDocumentSchema>;
