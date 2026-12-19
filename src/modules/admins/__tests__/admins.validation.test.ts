import { describe, expect, it } from "vitest";
import { updateAdminProfileSchema } from "../admins.validation.js";

const failedFields = (body: unknown): string[] => {
  const result = updateAdminProfileSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

const emailOfLength = (length: number): string => {
  const local = "a".repeat(64);
  const labels = ["b".repeat(60), "c".repeat(60), "d".repeat(60)].join(".");
  const tld = "e".repeat(length - local.length - 1 - labels.length - 1);
  return `${local}@${labels}.${tld}`;
};

const urlOfLength = (length: number): string => {
  const prefix = "https://cdn.example.com/";
  return prefix + "a".repeat(length - prefix.length);
};

describe("updateAdminProfileSchema", () => {
  it("trims the text fields and keeps the email's case", () => {
    expect(
      updateAdminProfileSchema.safeParse({ firstName: " Nour ", lastName: " Adel ", email: " Nour@Example.com ", currentPassword: "x" })
        .data,
    ).toStrictEqual({ firstName: "Nour", lastName: "Adel", email: "Nour@Example.com", currentPassword: "x" });
  });

  it.each([
    ["an empty body", {}],
    ["only the current password", { currentPassword: "Secret123!" }],
    ["only unknown fields", { createdAt: "2020-01-01", passwordHash: "x" }],
  ])("rejects %s as an empty update", (_name, body) => {
    expect(failedFields(body)).toEqual([""]);
  });

  it("drops unknown fields from a valid body", () => {
    expect(updateAdminProfileSchema.safeParse({ firstName: "Nour", userId: "other" }).data).toStrictEqual({
      firstName: "Nour",
    });
  });

  it.each(["firstName", "lastName"])("accepts a 100-character %s and rejects 101 characters, empty or blank", (field) => {
    expect(failedFields({ [field]: "a".repeat(100) })).toEqual([]);
    expect(failedFields({ [field]: "a".repeat(101) })).toEqual([field]);
    expect(failedFields({ [field]: "" })).toEqual([field]);
    expect(failedFields({ [field]: "   " })).toEqual([field]);
  });

  it.each(["No\u200Bur", "No\u0007ur", "No\u2028ur"])("rejects a name with an invisible character (%j)", (name) => {
    expect(failedFields({ firstName: name })).toEqual(["firstName"]);
  });

  it("accepts a 254-character email and rejects a 255-character one or an invalid one", () => {
    expect(failedFields({ email: emailOfLength(254), currentPassword: "x" })).toEqual([]);
    expect(failedFields({ email: emailOfLength(255), currentPassword: "x" })).toEqual(["email"]);
    expect(failedFields({ email: "not-an-email", currentPassword: "x" })).toEqual(["email"]);
  });

  it.each(["01001234567", "+0100123456", "+2010012", "+2010012345678901"])("rejects a phone not in E.164 (%s)", (phone) => {
    expect(failedFields({ phoneNumber: phone, currentPassword: "x" })).toEqual(["phoneNumber"]);
  });

  it("accepts a 2048-character image URL and null, and rejects 2049 characters or a non-http scheme", () => {
    expect(failedFields({ profileImageUrl: urlOfLength(2048) })).toEqual([]);
    expect(failedFields({ profileImageUrl: null })).toEqual([]);
    expect(failedFields({ profileImageUrl: urlOfLength(2049) })).toEqual(["profileImageUrl"]);
    expect(failedFields({ profileImageUrl: "javascript:alert(1)" })).toEqual(["profileImageUrl"]);
  });

  it.each([
    ["email", { email: "new@example.com" }],
    ["phone", { phoneNumber: "+201009876543" }],
  ])("requires the current password to change the %s", (_name, body) => {
    expect(failedFields(body)).toEqual(["currentPassword"]);
  });

  it("doesn't require the current password for name or image changes", () => {
    expect(failedFields({ firstName: "Nour", profileImageUrl: null })).toEqual([]);
  });

  it("rejects an empty or 129-character current password", () => {
    expect(failedFields({ email: "new@example.com", currentPassword: "" })).toEqual(["currentPassword"]);
    expect(failedFields({ email: "new@example.com", currentPassword: "a".repeat(128) })).toEqual([]);
    expect(failedFields({ email: "new@example.com", currentPassword: "a".repeat(129) })).toEqual(["currentPassword"]);
  });
});
