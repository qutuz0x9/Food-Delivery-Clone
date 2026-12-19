import { z } from "zod";
// Not ../drivers/index.js: it loads db, and the unit tests run in CI without a DATABASE_URL.
import { VEHICLE_TYPES } from "../drivers/drivers.types.js";
import { branchSchema, plainText } from "../restaurants/restaurants.validation.js";
import { ROLE_NAMES } from "./auth.types.js";

const E164_PHONE = /^\+[1-9]\d{7,14}$/;

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

const MIN_MANUFACTURE_YEAR = 1900;

export const registerCustomerSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(100, "First name must be at most 100 characters"),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .max(100, "Last name must be at most 100 characters"),
  phoneNumber: z
    .string()
    .trim()
    .regex(
      E164_PHONE,
      "Phone number must be in E.164 format, e.g. +201234567890",
    ),
});
export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;

export const loginCustomerSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters"),
});
export type LoginCustomerInput = z.infer<typeof loginCustomerSchema>;

const vehicleSchema = z.object({
  vehicleType: z.enum(VEHICLE_TYPES, "Vehicle type must be one of: car, motorcycle, scooter, bicycle, van, truck"),
  brand: z
    .string()
    .trim()
    .min(1, "Vehicle brand is required")
    .max(100, "Vehicle brand must be at most 100 characters"),
  model: z
    .string()
    .trim()
    .min(1, "Vehicle model is required")
    .max(100, "Vehicle model must be at most 100 characters"),
  color: z
    .string()
    .trim()
    .min(1, "Vehicle color can't be empty")
    .max(50, "Vehicle color must be at most 50 characters")
    .nullish(),
  plateNumber: z
    .string()
    .trim()
    .min(1, "Plate number can't be empty")
    .max(30, "Plate number must be at most 30 characters")
    .nullish(),
  manufactureYear: z
    .int("Manufacture year must be a whole number")
    .min(MIN_MANUFACTURE_YEAR, `Manufacture year must be ${MIN_MANUFACTURE_YEAR} or later`)
    .refine((year) => year <= new Date().getUTCFullYear() + 1, "Manufacture year can't be after next year")
    .nullish(),
  insuranceExpiryDate: z.iso.date("Insurance expiry date must be a real date in YYYY-MM-DD format").nullish(),
});

export const registerDriverSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  phoneNumber: z
    .string()
    .trim()
    .regex(
      E164_PHONE,
      "Phone number must be in E.164 format, e.g. +201234567890",
    ),
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(100, "First name must be at most 100 characters"),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .max(100, "Last name must be at most 100 characters"),
  dateOfBirth: z.iso
    .date("Date of birth must be a real date in YYYY-MM-DD format")
    .refine((date) => date <= todayIsoDate(), "Date of birth can't be in the future"),
  nationalId: z
    .string()
    .trim()
    .min(1, "National id is required")
    .max(30, "National id must be at most 30 characters"),
  licenseNumber: z
    .string()
    .trim()
    .min(1, "Licence number is required")
    .max(50, "Licence number must be at most 50 characters"),
  licenseExpiryDate: z.iso.date("Licence expiry date must be a real date in YYYY-MM-DD format"),
  workingCityId: z.uuid("Working city id must be a valid UUID"),
  vehicle: vehicleSchema,
});
export type RegisterDriverInput = z.infer<typeof registerDriverSchema>;

export const loginDriverSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters"),
});
export type LoginDriverInput = z.infer<typeof loginDriverSchema>;

export const registerRestaurantSchema = z.object({
  name: plainText("Name", 150),
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  phoneNumber: z
    .string()
    .trim()
    .regex(
      E164_PHONE,
      "Phone number must be in E.164 format, e.g. +201234567890",
    ),
  description: plainText("Description", 1000).nullable().optional(),
  branch: branchSchema,
});
export type RegisterRestaurantInput = z.infer<typeof registerRestaurantSchema>;

export const loginRestaurantSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters"),
});
export type LoginRestaurantInput = z.infer<typeof loginRestaurantSchema>;

export const loginAdminSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be at most 254 characters")
    .pipe(z.email("Invalid email address")),
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters"),
});
export type LoginAdminInput = z.infer<typeof loginAdminSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required")
      .max(128, "Current password must be at most 128 characters"),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters")
      .max(128, "New password must be at most 128 characters"),
    confirmPassword: z.string(),
  })
  .refine((body) => body.confirmPassword === body.newPassword, {
    error: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    error: "New password must be different from the current password",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const accessTokenClaimsSchema = z.object({
  sub: z.uuid(),
  role: z.enum(ROLE_NAMES),
});
export type AccessTokenPayload = z.infer<typeof accessTokenClaimsSchema>;
