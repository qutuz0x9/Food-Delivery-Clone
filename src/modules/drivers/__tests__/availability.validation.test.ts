import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordLocationSchema, updateAvailabilitySchema } from "../drivers.validation.js";

const position = { latitude: 30.0561, longitude: 31.2394 };

describe("updateAvailabilitySchema", () => {
  it.each(["available", "offline", "on_break"])("accepts %s", (availabilityStatus) => {
    expect(updateAvailabilitySchema.parse({ availabilityStatus })).toStrictEqual({ availabilityStatus });
  });

  it.each([{ availabilityStatus: "busy" }, { availabilityStatus: "sleeping" }, {}])("rejects %j", (body) => {
    expect(updateAvailabilitySchema.safeParse(body).success).toBe(false);
  });
});

describe("recordLocationSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-31T10:00:00Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    position,
    { latitude: -90, longitude: -180, heading: 0, speed: 0 },
    { latitude: 90, longitude: 180, heading: 359, speed: 999.99 },
    { ...position, heading: null, speed: null },
  ])("accepts %j", (body) => {
    expect(recordLocationSchema.parse(body)).toStrictEqual(body);
  });

  it.each([
    ["latitude", { ...position, latitude: 90.1 }],
    ["latitude", { longitude: 31.2394 }],
    ["longitude", { ...position, longitude: -180.1 }],
    ["heading", { ...position, heading: 360 }],
    ["heading", { ...position, heading: 90.5 }],
    ["speed", { ...position, speed: -1 }],
    ["speed", { ...position, speed: 1000 }],
    ["recordedAt", { ...position, recordedAt: "not-a-date" }],
    ["recordedAt", { ...position, recordedAt: "2026-12-31T10:00:00" }],
    ["recordedAt", { ...position, recordedAt: "2026-12-31T08:59:59Z" }],
  ])("rejects a bad %s in %j", (field, body) => {
    const result = recordLocationSchema.safeParse(body);

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toStrictEqual([field]);
  });

  it.each(["2026-12-31T10:01:00.000Z", "2026-12-31T09:00:00.000Z"])("accepts %s, right on the limit", (recordedAt) => {
    expect(recordLocationSchema.parse({ ...position, recordedAt }).recordedAt).toBe(recordedAt);
  });

  it("rejects a recordedAt in the future", () => {
    const result = recordLocationSchema.safeParse({ ...position, recordedAt: "2026-12-31T10:01:00.001Z" });

    expect(result.error?.issues.map((issue) => issue.message)).toStrictEqual(["Recorded at can't be in the future"]);
  });

  it("turns a recordedAt with +02:00 into UTC", () => {
    const result = recordLocationSchema.parse({ ...position, recordedAt: "2026-12-31T12:00:00+02:00" });

    expect(result.recordedAt).toBe("2026-12-31T10:00:00.000Z");
  });
});
