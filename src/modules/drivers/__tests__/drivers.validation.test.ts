import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  driverParamsSchema,
  updateDriverProfileSchema,
  updateDriverStatusSchema,
  updateVehicleSchema,
} from "../drivers.validation.js";

const failedFields = (body: unknown): string[] => {
  const result = updateDriverProfileSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("updateDriverProfileSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts every field at once and trims the text fields", () => {
    const result = updateDriverProfileSchema.parse({
      firstName: " Omar ",
      lastName: " Ali ",
      email: " Omar.New@Example.com ",
      phoneNumber: " +201009876543 ",
      dateOfBirth: "1990-01-01",
      licenseNumber: " LIC-1 ",
      licenseExpiryDate: "2029-01-01",
      workingCityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
      currentPassword: " secret ",
    });

    expect(result).toStrictEqual({
      firstName: "Omar",
      lastName: "Ali",
      email: "Omar.New@Example.com",
      phoneNumber: "+201009876543",
      dateOfBirth: "1990-01-01",
      licenseNumber: "LIC-1",
      licenseExpiryDate: "2029-01-01",
      workingCityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
      currentPassword: " secret ",
    });
  });

  it("rejects an empty body", () => {
    expect(failedFields({})).toEqual([""]);
  });

  it("rejects a body with only currentPassword", () => {
    expect(failedFields({ currentPassword: "secret" })).toEqual([""]);
  });

  it("drops the fields a driver can't change, so a body with only them is empty", () => {
    const body = { status: "active", availabilityStatus: "available", rating: 5, totalDeliveries: 9, nationalId: "1" };

    expect(failedFields(body)).toEqual([""]);
    expect(updateDriverProfileSchema.parse({ ...body, firstName: "Omar" })).toStrictEqual({ firstName: "Omar" });
  });

  it.each(["email", "phoneNumber"])("requires currentPassword when %s is sent", (field) => {
    const value = field === "email" ? "omar@example.com" : "+201009876543";

    expect(failedFields({ [field]: value })).toEqual(["currentPassword"]);
    expect(failedFields({ [field]: value, currentPassword: "secret" })).toEqual([]);
  });

  it("doesn't require currentPassword for the other fields", () => {
    expect(failedFields({ firstName: "Omar", workingCityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21" })).toEqual([]);
  });

  it.each([
    ["firstName", 100],
    ["lastName", 100],
    ["licenseNumber", 50],
  ])("accepts %s at %i characters and rejects one more", (field, max) => {
    expect(failedFields({ [field]: "a".repeat(max) })).toEqual([]);
    expect(failedFields({ [field]: "a".repeat(max + 1) })).toEqual([field]);
  });

  it.each(["firstName", "lastName", "licenseNumber"])("rejects %s when blank after trimming", (field) => {
    expect(failedFields({ [field]: "   " })).toEqual([field]);
  });

  it("rejects a name with an invisible character", () => {
    expect(failedFields({ firstName: "Om\u200Bar" })).toEqual(["firstName"]);
  });

  it("rejects an invalid email or a phone number not in E.164", () => {
    expect(failedFields({ email: "nope", currentPassword: "x" })).toEqual(["email"]);
    expect(failedFields({ phoneNumber: "01009876543", currentPassword: "x" })).toEqual(["phoneNumber"]);
  });

  it("accepts today as the date of birth and rejects tomorrow and null", () => {
    expect(failedFields({ dateOfBirth: "2026-12-17" })).toEqual([]);
    expect(failedFields({ dateOfBirth: "2026-12-18" })).toEqual(["dateOfBirth"]);
    expect(failedFields({ dateOfBirth: null })).toEqual(["dateOfBirth"]);
  });

  it("rejects a licence expiry date that isn't a real date", () => {
    expect(failedFields({ licenseExpiryDate: "2029-02-30" })).toEqual(["licenseExpiryDate"]);
  });

  it("rejects a working city id that isn't a UUID", () => {
    expect(failedFields({ workingCityId: "giza" })).toEqual(["workingCityId"]);
  });

  it("rejects a current password longer than 128 characters", () => {
    expect(failedFields({ firstName: "Omar", currentPassword: "a".repeat(128) })).toEqual([]);
    expect(failedFields({ firstName: "Omar", currentPassword: "a".repeat(129) })).toEqual(["currentPassword"]);
  });
});

describe("updateDriverStatusSchema", () => {
  it.each(["active", "inactive"])("accepts %s", (status) => {
    expect(updateDriverStatusSchema.parse({ status })).toStrictEqual({ status });
  });

  it.each([
    ["pending, which can't be set by hand", { status: "pending" }],
    ["an unknown value", { status: "suspended" }],
    ["a different case", { status: "Active" }],
    ["a missing status", {}],
  ])("rejects %s on status", (_name, body) => {
    const result = updateDriverStatusSchema.safeParse(body);

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["status"]);
  });
});

describe("driverParamsSchema", () => {
  it("accepts a UUID and rejects anything else on driverId", () => {
    expect(driverParamsSchema.safeParse({ driverId: "e035c191-7d58-42be-9f78-c9a9351192dd" }).success).toBe(true);
    expect(driverParamsSchema.safeParse({ driverId: "driver-1" }).error?.issues[0]?.path).toEqual(["driverId"]);
  });
});

describe("updateVehicleSchema", () => {
  it.each([
    [{ color: "  Black  " }, { color: "Black" }],
    [{ color: null }, { color: null }],
    [{ plateNumber: "XY 1", isActive: true, driverId: "other" }, { plateNumber: "XY 1" }],
  ])("keeps only what was sent in %j", (body, expected) => {
    expect(updateVehicleSchema.parse(body)).toStrictEqual(expected);
  });

  it.each([
    {}, { isActive: false }, { brand: null }, { brand: "" }, { color: "a".repeat(51) }, { manufactureYear: 1899 },
    { plateNumber: "ABC\u200b1234" }, { brand: "K\u0000" }, { model: "Ri\no" }, { color: "Red\u202e" },
    { insuranceExpiryDate: "0000-01-01" },
  ])(
    "rejects %j",
    (body) => {
      expect(updateVehicleSchema.safeParse(body).success).toBe(false);
    },
  );
});
