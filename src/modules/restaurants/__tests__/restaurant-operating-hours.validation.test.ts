import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  operatingHourParamsSchema,
  replaceOperatingHoursSchema,
  updateOperatingHourSchema,
} from "../restaurant-operating-hours.validation.js";

const openDay = (dayOfWeek: number) => ({ dayOfWeek, opensAt: "09:00", closesAt: "23:00", isClosed: false });

const week = () => [0, 1, 2, 3, 4, 5, 6].map((day) => openDay(day));

const failedPaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

describe("replaceOperatingHoursSchema", () => {
  it("accepts a full week with overnight hours and a closed day without times", () => {
    const days = [...week().slice(0, 5), { ...openDay(5), opensAt: "12:00", closesAt: "01:00" }, { dayOfWeek: 6, isClosed: true }];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(result.success).toBe(true);
  });

  it("trims the times", () => {
    const days = [{ ...openDay(0), opensAt: " 09:00 " }, ...week().slice(1)];

    const result = replaceOperatingHoursSchema.parse({ operatingHours: days });

    expect(result.operatingHours[0]?.opensAt).toBe("09:00");
  });

  it("accepts a closed day that keeps its times, and equal opening and closing times", () => {
    const days = [{ ...openDay(0), isClosed: true }, { ...openDay(1), closesAt: "09:00" }, ...week().slice(2)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(result.success).toBe(true);
  });

  it.each([
    ["six entries", week().slice(0, 6)],
    ["eight entries", [...week(), openDay(0)]],
    ["no entries", []],
  ])("refuses %s on operatingHours", (_name, days) => {
    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(failedPaths(result)).toEqual(["operatingHours"]);
  });

  it("refuses a day that appears twice", () => {
    const days = [...week().slice(0, 6), openDay(0)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(failedPaths(result)).toEqual(["operatingHours"]);
  });

  it.each([-1, 7, 1.5, "1"])("refuses dayOfWeek %s", (dayOfWeek) => {
    const days = [{ ...openDay(0), dayOfWeek }, ...week().slice(1)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(failedPaths(result)).toEqual(["operatingHours.0.dayOfWeek"]);
  });

  it.each(["24:00", "9:00", "09:00:00", "09:60", "9am", ""])("refuses opensAt %j", (opensAt) => {
    const days = [{ ...openDay(0), opensAt }, ...week().slice(1)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(failedPaths(result)).toEqual(["operatingHours.0.opensAt"]);
  });

  it.each(["00:00", "23:59"])("accepts the boundary time %s", (time) => {
    const days = [{ ...openDay(0), opensAt: time, closesAt: time }, ...week().slice(1)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(result.success).toBe(true);
  });

  it.each([
    ["opensAt", { dayOfWeek: 0, closesAt: "23:00", isClosed: false }],
    ["opensAt", { dayOfWeek: 0, opensAt: null, closesAt: "23:00", isClosed: false }],
    ["closesAt", { dayOfWeek: 0, opensAt: "09:00", isClosed: false }],
    ["closesAt", { dayOfWeek: 0, opensAt: "09:00", closesAt: null, isClosed: false }],
  ])("refuses an open day with no %s", (field, day) => {
    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: [day, ...week().slice(1)] });

    expect(failedPaths(result)).toEqual([`operatingHours.0.${field}`]);
  });

  it("refuses a missing isClosed", () => {
    const days = [{ dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00" }, ...week().slice(1)];

    const result = replaceOperatingHoursSchema.safeParse({ operatingHours: days });

    expect(failedPaths(result)).toEqual(["operatingHours.0.isClosed"]);
  });

  it("refuses a missing operatingHours", () => {
    const result = replaceOperatingHoursSchema.safeParse({});

    expect(failedPaths(result)).toEqual(["operatingHours"]);
  });
});

describe("updateOperatingHourSchema", () => {
  it.each([{ opensAt: "10:00" }, { closesAt: null }, { isClosed: true }, { isClosed: false }, { opensAt: null, isClosed: true }])(
    "accepts %j",
    (body) => {
      const result = updateOperatingHourSchema.safeParse(body);

      expect(result.success).toBe(true);
    },
  );

  it("refuses an empty body", () => {
    const result = updateOperatingHourSchema.safeParse({});

    expect(result.success).toBe(false);
  });

  it.each([
    ["opensAt", { opensAt: null, isClosed: false }],
    ["closesAt", { closesAt: null, isClosed: false }],
  ])("refuses isClosed false with a null %s", (field, body) => {
    const result = updateOperatingHourSchema.safeParse(body);

    expect(failedPaths(result)).toEqual([field]);
  });

  it.each([
    ["isClosed", { isClosed: "yes" }],
    ["closesAt", { closesAt: "25:00" }],
  ])("refuses a bad %s", (field, body) => {
    const result = updateOperatingHourSchema.safeParse(body);

    expect(failedPaths(result)).toEqual([field]);
  });
});

describe("operatingHourParamsSchema", () => {
  it.each(["branchId", "operatingHourId"])("refuses a %s that is not a UUID", (field) => {
    const params = {
      branchId: "8c1f0a52-3b7d-4e9a-a6c4-2d5e7f9b1a30",
      operatingHourId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      [field]: "not-a-uuid",
    };

    const result = operatingHourParamsSchema.safeParse(params);

    expect(failedPaths(result)).toEqual([field]);
  });
});
