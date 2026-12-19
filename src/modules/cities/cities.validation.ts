import { z } from "zod";
import { CONTROL_OR_FORMAT_CHARACTER } from "../customers/customers.validation.js";

const placeName = (label: string) =>
  z
    .string(`${label} must be a string`)
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`)
    .refine((value) => !CONTROL_OR_FORMAT_CHARACTER.test(value), `${label} contains invisible characters`);

const capitalizeFirstLetter = (value: string): string => value.charAt(0).toLocaleUpperCase() + value.slice(1);

const cityName = placeName("Name").transform(capitalizeFirstLetter);

export const createCitySchema = z.object({
  name: cityName,
  country: placeName("Country"),
});
export type CreateCityInput = z.infer<typeof createCitySchema>;

export const updateCitySchema = z
  .object({
    name: cityName.optional(),
    country: placeName("Country").optional(),
    isActive: z.boolean("isActive must be true or false").optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, "Send at least one field to update");
export type UpdateCityInput = z.infer<typeof updateCitySchema>;

export const cityParamsSchema = z.object({
  cityId: z.uuid("City id must be a valid UUID"),
});
export type CityParams = z.infer<typeof cityParamsSchema>;
