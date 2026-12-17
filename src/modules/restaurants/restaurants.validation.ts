import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";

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
