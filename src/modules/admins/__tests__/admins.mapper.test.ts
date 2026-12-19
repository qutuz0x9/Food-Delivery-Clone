import { describe, expect, it } from "vitest";
import { toAdminProfileResponse } from "../admins.mapper.js";
import type { AdminRow } from "../admins.types.js";

const adminRow = {
  id: "admin-1",
  userId: "user-1",
  firstName: "Nour",
  lastName: "Adel",
  profileImageUrl: "https://cdn.example.com/admins/nour.jpg",
  createdAt: "2026-08-21 10:00:00",
  updatedAt: "2026-12-18 09:30:00",
} as unknown as AdminRow;

const user = { email: "nour.adel@example.com", phoneNumber: "+201000000001" };

describe("toAdminProfileResponse", () => {
  it("lists the profile field by field, with the user's contact and ISO timestamps", () => {
    expect(toAdminProfileResponse(adminRow, user)).toStrictEqual({
      id: "admin-1",
      firstName: "Nour",
      lastName: "Adel",
      email: "nour.adel@example.com",
      phoneNumber: "+201000000001",
      profileImageUrl: "https://cdn.example.com/admins/nour.jpg",
      createdAt: "2026-08-21T10:00:00.000Z",
      updatedAt: "2026-12-18T09:30:00.000Z",
    });
  });

  it("keeps a null updatedAt and a null profile image as null", () => {
    const response = toAdminProfileResponse(
      { ...adminRow, updatedAt: null, profileImageUrl: null } as AdminRow,
      user,
    );

    expect(response.updatedAt).toBeNull();
    expect(response.profileImageUrl).toBeNull();
  });
});
