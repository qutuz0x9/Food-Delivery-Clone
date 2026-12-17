import { z } from "zod";
import { ROLE_NAMES } from "./auth.types.js";

const E164_PHONE = /^\+[1-9]\d{7,14}$/;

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
