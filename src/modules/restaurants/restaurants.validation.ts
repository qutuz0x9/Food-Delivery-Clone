import { z } from "zod";
import { paginationQuerySchema } from "../../common/pagination.js";
import { CONTROL_OR_FORMAT_CHARACTER, E164_PHONE } from "../customers/customers.validation.js";
import {
  BRANCH_AVAILABILITY_STATUSES,
  PUBLIC_RESTAURANT_SORTS,
  RESTAURANT_STATUSES,
  type AccountStatus,
} from "./restaurants.types.js";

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

// Checked against the contract's account_status enum, so a renamed or removed value fails to compile.
const ACCOUNT_STATUSES = {
  active: "active",
  inactive: "inactive",
  locked: "locked",
  suspended: "suspended",
} as const satisfies Record<string, AccountStatus>;

export const adminRestaurantListQuerySchema = paginationQuerySchema.extend({
  search: z
    .string("Search must be text")
    .trim()
    .min(1, "Search must not be empty")
    .max(100, "Search must be at most 100 characters")
    .optional(),
  status: z.enum(RESTAURANT_STATUSES, "Status must be pending, approved or rejected").optional(),
  accountStatus: z.enum(ACCOUNT_STATUSES, "Account status must be active, inactive, locked or suspended").optional(),
  cityId: z.uuid("City id must be a valid UUID").optional(),
});
export type AdminRestaurantListQuery = z.infer<typeof adminRestaurantListQuerySchema>;

export const restaurantParamsSchema = z.object({
  restaurantId: z.uuid("Restaurant id must be a valid UUID"),
});
export type RestaurantParams = z.infer<typeof restaurantParamsSchema>;

// Reject blank query strings so Number("") doesn't silently turn into 0.
const queryNumber = (label: string) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
    z.coerce.number(`${label} must be a number`),
  );

export const publicRestaurantListQuerySchema = paginationQuerySchema.extend({
  search: z
    .string("Search must be text")
    .trim()
    .min(1, "Search must not be empty")
    .max(150, "Search must be at most 150 characters")
    .optional(),
  cityId: z.uuid("City id must be a valid UUID").optional(),
  cuisine: z
    .string("Cuisine must be text")
    .trim()
    .min(1, "Cuisine must not be empty")
    .max(150, "Cuisine must be at most 150 characters")
    .optional(),
  availabilityStatus: z
    .enum(BRANCH_AVAILABILITY_STATUSES, "Availability status must be open, closed or busy")
    .optional(),
  minRating: queryNumber("Minimum rating")
    .pipe(
      z
        .number("Minimum rating must be a number")
        .min(0, "Minimum rating must be between 0 and 5")
        .max(5, "Minimum rating must be between 0 and 5"),
    )
    .optional(),
  maxDeliveryFee: queryNumber("Maximum delivery fee")
    .pipe(
      z
        .number("Maximum delivery fee must be a number")
        .min(0, "Maximum delivery fee can't be negative")
        .max(MAX_AMOUNT, `Maximum delivery fee must be at most ${MAX_AMOUNT}`),
    )
    .optional(),
  sort: z
    .enum(PUBLIC_RESTAURANT_SORTS, "Sort must be rating_desc, delivery_time_asc, delivery_fee_asc or name_asc")
    .default(PUBLIC_RESTAURANT_SORTS.rating_desc),
});
export type PublicRestaurantListQuery = z.infer<typeof publicRestaurantListQuerySchema>;
