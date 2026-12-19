import { describe, expect, it, vi } from "vitest";
import type { AdminsRepository } from "../admins.repository.js";
import { AdminsService } from "../admins.service.js";
import type { AdminWithUserRow } from "../admins.types.js";

const adminRow = {
  id: "admin-1",
  userId: "user-1",
  firstName: "Nour",
  lastName: "Adel",
  profileImageUrl: null,
  createdAt: "2026-08-21 10:00:00",
  updatedAt: null,
  user: { email: "nour.adel@example.com", phoneNumber: "+201000000001" },
} as unknown as AdminWithUserRow;

const setup = () => {
  const findByUserId = vi.fn(
    async (_userId: string, _client?: unknown): Promise<AdminWithUserRow | null> => adminRow,
  );
  const service = new AdminsService({ findByUserId } as unknown as AdminsRepository);
  return { service, findByUserId };
};

describe("AdminsService", () => {
  describe("findProfileByUserId", () => {
    it("returns the mapped profile of that user's admin row", async () => {
      const { service, findByUserId } = setup();

      const profile = await service.findProfileByUserId("user-1");

      expect(profile).toStrictEqual({
        id: "admin-1",
        firstName: "Nour",
        lastName: "Adel",
        email: "nour.adel@example.com",
        phoneNumber: "+201000000001",
        profileImageUrl: null,
        createdAt: "2026-08-21T10:00:00.000Z",
        updatedAt: null,
      });
      expect(findByUserId).toHaveBeenCalledExactlyOnceWith("user-1");
    });

    it("returns null when the user has no admin row", async () => {
      const { service, findByUserId } = setup();
      findByUserId.mockResolvedValue(null);

      expect(await service.findProfileByUserId("user-1")).toBeNull();
    });

    it("returns null when the admin row comes without its user", async () => {
      const { service, findByUserId } = setup();
      findByUserId.mockResolvedValue({ ...adminRow, user: null } as AdminWithUserRow);

      expect(await service.findProfileByUserId("user-1")).toBeNull();
    });
  });
});
