import { describe, expect, it } from "vitest";
import {
  branchAvailabilitySchema,
  branchParamsSchema,
  createBranchSchema,
  updateBranchSchema,
} from "../restaurant-branches.validation.js";

const CITY_ID = "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21";

const validBranch = {
  label: "Ramses Branch",
  cityId: CITY_ID,
  street: "15 Ramses St",
  building: "Building 4",
  latitude: 30.0561,
  longitude: 31.2394,
};

const failedFields = (schema: typeof createBranchSchema | typeof updateBranchSchema, body: unknown): string[] => {
  const result = schema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("createBranchSchema", () => {
  it("accepts a full branch and trims the text fields", () => {
    const result = createBranchSchema.parse({ ...validBranch, label: " Ramses Branch ", street: " 15 Ramses St " });

    expect(result).toStrictEqual(validBranch);
  });

  it("accepts a branch with no building, or a null building", () => {
    const { building: _building, ...withoutBuilding } = validBranch;

    expect(failedFields(createBranchSchema, withoutBuilding)).toEqual([]);
    expect(failedFields(createBranchSchema, { ...validBranch, building: null })).toEqual([]);
  });

  it("names every missing required field", () => {
    expect(failedFields(createBranchSchema, {}).sort()).toEqual(["cityId", "label", "latitude", "longitude", "street"]);
  });

  it.each([
    ["label", "a".repeat(100), "a".repeat(101)],
    ["street", "a".repeat(255), "a".repeat(256)],
    ["building", "a".repeat(100), "a".repeat(101)],
  ])("accepts %s at its maximum length and rejects one more character", (field, longest, tooLong) => {
    expect(failedFields(createBranchSchema, { ...validBranch, [field]: longest })).toEqual([]);
    expect(failedFields(createBranchSchema, { ...validBranch, [field]: tooLong })).toEqual([field]);
  });

  it.each([
    ["label", "   "],
    ["street", ""],
    ["label", "Ramses\u200bBranch"],
    ["cityId", "cairo"],
  ])("rejects %s = %j", (field, value) => {
    expect(failedFields(createBranchSchema, { ...validBranch, [field]: value })).toEqual([field]);
  });

  it.each([
    ["latitude", 90, 90.0001],
    ["latitude", -90, -90.0001],
    ["longitude", 180, 180.0001],
    ["longitude", -180, -180.0001],
  ])("accepts %s at %d and rejects %d", (field, edge, outside) => {
    expect(failedFields(createBranchSchema, { ...validBranch, [field]: edge })).toEqual([]);
    expect(failedFields(createBranchSchema, { ...validBranch, [field]: outside })).toEqual([field]);
  });
});

describe("updateBranchSchema", () => {
  it("accepts one field, including isActive alone", () => {
    expect(updateBranchSchema.parse({ isActive: false })).toStrictEqual({ isActive: false });
    expect(updateBranchSchema.parse({ street: " 20 Ramses St " })).toStrictEqual({ street: "20 Ramses St" });
  });

  it("accepts a null building to remove it", () => {
    expect(updateBranchSchema.parse({ building: null })).toStrictEqual({ building: null });
  });

  it("rejects an empty body", () => {
    expect(updateBranchSchema.safeParse({}).success).toBe(false);
  });

  it("rejects isActive that isn't true or false", () => {
    expect(failedFields(updateBranchSchema, { isActive: "yes" })).toEqual(["isActive"]);
  });

  it("keeps the create rules for each field it gets", () => {
    expect(failedFields(updateBranchSchema, { label: "a".repeat(101) })).toEqual(["label"]);
    expect(failedFields(updateBranchSchema, { latitude: 91 })).toEqual(["latitude"]);
  });
});

describe("branchAvailabilitySchema", () => {
  it.each(["open", "closed", "busy"])("accepts %s", (availabilityStatus) => {
    expect(branchAvailabilitySchema.parse({ availabilityStatus })).toStrictEqual({ availabilityStatus });
  });

  it.each([["an unknown value", { availabilityStatus: "paused" }], ["no value", {}]])(
    "rejects %s on availabilityStatus",
    (_name, body) => {
      const result = branchAvailabilitySchema.safeParse(body);

      expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["availabilityStatus"]);
    },
  );
});

describe("branchParamsSchema", () => {
  it("accepts a UUID and rejects anything else on branchId", () => {
    expect(branchParamsSchema.safeParse({ branchId: CITY_ID }).success).toBe(true);
    expect(branchParamsSchema.safeParse({ branchId: "main" }).error?.issues[0]?.path).toEqual(["branchId"]);
  });
});
