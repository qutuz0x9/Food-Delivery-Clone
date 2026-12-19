import type { AdminProfileResponse } from "../admins/index.js";
import type { DriverProfileResponse } from "../drivers/index.js";
import type { RegisteredRestaurantResponse, RestaurantProfileResponse } from "../restaurants/index.js";
import type { UserRow } from "./auth.repository.js";

export const ROLE_NAMES = {
  admin: "Admin",
  customer: "Customer",
  restaurant: "Restaurant",
  driver: "Driver",
} as const;

export type RoleName = (typeof ROLE_NAMES)[keyof typeof ROLE_NAMES];

export interface AuthContext {
  readonly userId: string;
  readonly role: RoleName;
}

export const VERIFICATION_CHANNELS = { email: "email", phone: "phone" } as const;

export type VerificationChannel = (typeof VERIFICATION_CHANNELS)[keyof typeof VERIFICATION_CHANNELS];

export interface UserContactChanges {
  readonly email?: string;
  readonly normalizedEmail?: string;
  readonly phoneNumber?: string;
  readonly emailVerifiedAt?: null;
  readonly phoneVerifiedAt?: null;
}

export interface CustomerResponse {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phoneNumber: string;
}

export interface IssuedRefreshToken {
  readonly id: string;
  readonly token: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface RequestContext {
  readonly ipAddress: string | null;
}

export interface RegisterCustomerResult {
  readonly customer: CustomerResponse;
  readonly accessToken: string;
  readonly refreshToken: IssuedRefreshToken;
}

export type LoginCustomerResult = RegisterCustomerResult;

export interface RegisterDriverResult {
  readonly driver: DriverProfileResponse;
}

export interface LoginDriverResult {
  readonly driver: DriverProfileResponse;
  readonly accessToken: string;
  readonly refreshToken: IssuedRefreshToken;
}

export interface SessionTokens {
  readonly accessToken: string;
  readonly refreshToken: IssuedRefreshToken;
}

export type RefreshCustomerResult = SessionTokens;

export type RefreshDriverResult = SessionTokens;

export type RegisterRestaurantResult = RegisteredRestaurantResponse;

export interface LoginRestaurantResult {
  readonly restaurant: RestaurantProfileResponse;
  readonly accessToken: string;
  readonly refreshToken: IssuedRefreshToken;
}

export type RefreshRestaurantResult = SessionTokens;

export interface LoginAdminResult {
  readonly admin: AdminProfileResponse;
  readonly accessToken: string;
  readonly refreshToken: IssuedRefreshToken;
}

export type RefreshAdminResult = SessionTokens;

export const REVOKED_REASONS = {
  rotated: "rotated",
  reuseDetected: "reuse_detected",
  logout: "logout",
  contactChanged: "contact_changed",
  passwordChanged: "password_changed",
} as const;

export type RevokedReason = (typeof REVOKED_REASONS)[keyof typeof REVOKED_REASONS];

export type AccountStatus = UserRow["accountStatus"];
export type InactiveAccountStatus = Exclude<AccountStatus, "active">;
