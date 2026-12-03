import { afterEach, describe, expect, it, vi } from "vitest";
import { updateCustomerProfileSchema } from "../customers.validation.js";

const failedFields = (body: unknown): string[] => {
  const result = updateCustomerProfileSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

afterEach(() => {
  vi.useRealTimers();
});

describe("updateCustomerProfileSchema", () => {
  it("accepts a body with one field and trims it", () => {
    const result = updateCustomerProfileSchema.safeParse({ firstName: "  Ann  " });

    expect(result.success).toBe(true);
    expect(result.data).toStrictEqual({ firstName: "Ann" });
  });

  it("requires currentPassword when the email is sent", () => {
    const result = updateCustomerProfileSchema.safeParse({ email: "john.doe@example.com" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toStrictEqual(["currentPassword"]);
  });

  it("requires currentPassword when the phone number is sent", () => {
    expect(failedFields({ phoneNumber: "+201234567890" })).toStrictEqual(["currentPassword"]);
  });

  it("accepts an email change with currentPassword and trims both contact fields", () => {
    const result = updateCustomerProfileSchema.safeParse({
      email: "  john.doe@example.com ",
      phoneNumber: " +201234567890 ",
      currentPassword: "StrongPassword123!",
    });

    expect(result.data).toStrictEqual({
      email: "john.doe@example.com",
      phoneNumber: "+201234567890",
      currentPassword: "StrongPassword123!",
    });
  });

  it("rejects an empty body", () => {
    const result = updateCustomerProfileSchema.safeParse({});

    expect(result.success).toBe(false);
  });

  it.each([
    ["only unknown fields", { role: "admin", accountStatus: "active" }],
    ["only currentPassword", { currentPassword: "StrongPassword123!" }],
  ])("rejects a body with %s like an empty body", (_case, body) => {
    expect(failedFields(body)).toStrictEqual([""]);
  });

  it("drops fields a customer must never set", () => {
    const result = updateCustomerProfileSchema.safeParse({
      gender: "female",
      accountStatus: "active",
      emailVerifiedAt: "2026-01-01 00:00:00",
      passwordHash: "x",
      userId: "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f",
    });

    expect(result.data).toStrictEqual({ gender: "female" });
  });

  describe.each(["firstName", "lastName"])("%s", (field) => {
    it.each([
      ["1 character", "A"],
      ["100 characters", "a".repeat(100)],
      ["an Arabic name", "محمد"],
    ])("accepts %s", (_case, value) => {
      expect(failedFields({ [field]: value })).toStrictEqual([]);
    });

    it.each([
      ["an empty string", ""],
      ["only spaces", "   "],
      ["101 characters", "a".repeat(101)],
      ["a right-to-left override", "Ann‮evil"],
      ["a control character", "Ann\u0007"],
      ["null", null],
    ])("rejects %s", (_case, value) => {
      expect(failedFields({ [field]: value })).toStrictEqual([field]);
    });
  });

  it.each([
    ["email", null],
    ["phoneNumber", null],
  ])("rejects null for %s", (field, value) => {
    expect(failedFields({ [field]: value, currentPassword: "StrongPassword123!" })).toStrictEqual([field]);
  });

  it.each(["profileImageUrl", "dateOfBirth", "gender"])("keeps null for %s so the value is cleared", (field) => {
    const result = updateCustomerProfileSchema.safeParse({ [field]: null });

    expect(result.data).toStrictEqual({ [field]: null });
  });

  it.each([
    ["not in E.164 format", "01234567890"],
    ["text", "hello"],
    ["too short", "+2012345"],
  ])("rejects a phone number %s", (_case, phoneNumber) => {
    expect(failedFields({ phoneNumber, currentPassword: "StrongPassword123!" })).toStrictEqual(["phoneNumber"]);
  });

  it.each([
    ["a bad format", "not-an-email"],
    ["255 characters", `${"a".repeat(243)}@example.com`],
  ])("rejects an email with %s", (_case, email) => {
    expect(failedFields({ email, currentPassword: "StrongPassword123!" })).toStrictEqual(["email"]);
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:image/png;base64,AAAA"],
    ["ftp:", "ftp://cdn.example.com/a.jpg"],
    ["not a URL", "profile.jpg"],
    ["over 2048 characters", `https://cdn.example.com/${"a".repeat(2025)}`],
  ])("rejects a profile image URL with %s", (_case, profileImageUrl) => {
    expect(failedFields({ profileImageUrl })).toStrictEqual(["profileImageUrl"]);
  });

  it("accepts an https profile image URL", () => {
    expect(failedFields({ profileImageUrl: "https://cdn.example.com/profiles/7d8c5e9a.jpg" })).toStrictEqual([]);
  });

  it("accepts today as the date of birth", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));

    expect(failedFields({ dateOfBirth: "2026-12-03" })).toStrictEqual([]);
  });

  it.each([
    ["tomorrow", "2026-12-04"],
    ["an impossible day", "2023-02-29"],
    ["a datetime", "1995-06-15T00:00:00Z"],
    ["a number", 19950615],
  ])("rejects %s as the date of birth", (_case, dateOfBirth) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));

    expect(failedFields({ dateOfBirth })).toStrictEqual(["dateOfBirth"]);
  });

  it.each([
    ["the wrong letter case", "Male"],
    ["an unknown value", "other"],
  ])("rejects a gender with %s", (_case, gender) => {
    expect(failedFields({ gender })).toStrictEqual(["gender"]);
  });

  it("rejects an array body", () => {
    expect(updateCustomerProfileSchema.safeParse([{ firstName: "Ann" }]).success).toBe(false);
  });
});
