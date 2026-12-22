import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminDriverDocumentParamsSchema,
  driverDocumentParamsSchema,
  reviewDriverDocumentSchema,
  uploadDriverDocumentSchema,
} from "../drivers.validation.js";

const failedFields = (input: unknown): string[] => {
  const result = uploadDriverDocumentSchema.safeParse(input);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("uploadDriverDocumentSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T10:00:00.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    "driver_license", "national_id", "passport", "insurance",
    "vehicle_registration", "background_check", "medical_certificate", "other",
  ])("accepts the document type %s", (documentType) => {
    expect(uploadDriverDocumentSchema.parse({ documentType })).toStrictEqual({ documentType });
  });

  it.each([undefined, "", "selfie", "Passport"])("refuses the document type %j", (documentType) => {
    expect(failedFields({ documentType })).toStrictEqual(["documentType"]);
  });

  it("drops fields the driver can't choose", () => {
    const input = { documentType: "passport", status: "verified", driverId: "someone-else", fileUrl: "https://x.example" };

    expect(uploadDriverDocumentSchema.parse(input)).toStrictEqual({ documentType: "passport" });
  });

  it.each(["2026-12-22", "2026-12-23"])("accepts the expiry date %s when today is 2026-12-22", (expiryDate) => {
    expect(failedFields({ documentType: "passport", expiryDate })).toStrictEqual([]);
  });

  it.each(["2026-12-21", "2027-02-30", "22-12-2027", "", "2027-01-01T00:00:00Z"])(
    "refuses the expiry date %j",
    (expiryDate) => {
      expect(failedFields({ documentType: "passport", expiryDate })).toStrictEqual(["expiryDate"]);
    },
  );
});

describe("driverDocumentParamsSchema", () => {
  it("refuses a documentId that is not a UUID", () => {
    expect(driverDocumentParamsSchema.safeParse({ documentId: "abc" }).success).toBe(false);
  });
});

describe("adminDriverDocumentParamsSchema", () => {
  it("refuses a driverId and a documentId that are not UUIDs", () => {
    const result = adminDriverDocumentParamsSchema.safeParse({ driverId: "abc", documentId: "def" });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toStrictEqual(["driverId", "documentId"]);
  });
});

describe("reviewDriverDocumentSchema", () => {
  it.each(["verified", "rejected", "expired"])("accepts the status %s", (status) => {
    expect(reviewDriverDocumentSchema.parse({ status, verifiedAt: "2020-01-01" })).toStrictEqual({ status });
  });

  it.each(["submitted", "pending", "approved", "", undefined, null])("refuses the status %j", (status) => {
    expect(reviewDriverDocumentSchema.safeParse({ status }).error?.issues[0]?.path).toStrictEqual(["status"]);
  });
});
