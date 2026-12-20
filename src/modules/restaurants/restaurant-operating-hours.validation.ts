import { z } from "zod";

const DAYS_IN_WEEK = 7;
const HOURS_AND_MINUTES = /^([01]\d|2[0-3]):[0-5]\d$/;

const time = (label: string) =>
  z
    .string(`${label} must be a string`)
    .trim()
    .regex(HOURS_AND_MINUTES, `${label} must be a time in HH:mm format, e.g. 09:00`);

const hasTimeWhenOpen = (time: string | null | undefined, isClosed: boolean | undefined): boolean =>
  isClosed !== false || (time !== undefined && time !== null);

export const operatingHourParamsSchema = z.object({
  branchId: z.uuid("Branch id must be a valid UUID"),
  operatingHourId: z.uuid("Operating hour id must be a valid UUID"),
});
export type OperatingHourParams = z.infer<typeof operatingHourParamsSchema>;

const operatingDaySchema = z
  .object({
    dayOfWeek: z
      .int("Day of week must be a whole number")
      .min(0, "Day of week must be between 0 (Sunday) and 6 (Saturday)")
      .max(6, "Day of week must be between 0 (Sunday) and 6 (Saturday)"),
    opensAt: time("Opening time").nullable().optional(),
    closesAt: time("Closing time").nullable().optional(),
    isClosed: z.boolean("isClosed must be true or false"),
  })
  .refine((day) => hasTimeWhenOpen(day.opensAt, day.isClosed), {
    error: "An open day needs an opening time",
    path: ["opensAt"],
  })
  .refine((day) => hasTimeWhenOpen(day.closesAt, day.isClosed), {
    error: "An open day needs a closing time",
    path: ["closesAt"],
  });

export const replaceOperatingHoursSchema = z.object({
  operatingHours: z
    .array(operatingDaySchema, "Operating hours must be a list")
    .length(DAYS_IN_WEEK, `Operating hours must have exactly ${DAYS_IN_WEEK} entries, one per day`)
    .refine(
      (days) => new Set(days.map((day) => day.dayOfWeek)).size === days.length,
      "Each day of the week must appear exactly once",
    ),
});
export type ReplaceOperatingHoursInput = z.infer<typeof replaceOperatingHoursSchema>;

export const updateOperatingHourSchema = z
  .object({
    opensAt: time("Opening time").nullable().optional(),
    closesAt: time("Closing time").nullable().optional(),
    isClosed: z.boolean("isClosed must be true or false").optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update")
  .refine((body) => body.opensAt !== null || body.isClosed !== false, {
    error: "An open day needs an opening time",
    path: ["opensAt"],
  })
  .refine((body) => body.closesAt !== null || body.isClosed !== false, {
    error: "An open day needs a closing time",
    path: ["closesAt"],
  });
export type UpdateOperatingHourInput = z.infer<typeof updateOperatingHourSchema>;
