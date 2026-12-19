import { describe, expect, it, vi } from "vitest";
import type { TransactionRunner, Tx } from "../../../prisma/db.js";
import type { AccountsService, UserContactChanges } from "../../auth/index.js";
import {
  EmailAlreadyExistsError,
  InvalidCurrentPasswordError,
  PhoneNumberInUseError,
} from "../../auth/auth.errors.js";
import { AdminNotFoundError } from "../admins.errors.js";
import type { AdminsRepository } from "../admins.repository.js";
import { AdminsService } from "../admins.service.js";
import type { AdminProfileChanges, AdminWithUserRow } from "../admins.types.js";

const adminRow = {
  id: "admin-1",
  userId: "user-1",
  firstName: "Nour",
  lastName: "Adel",
  profileImageUrl: null,
  createdAt: "2026-08-21 10:00:00",
  updatedAt: null,
  user: { email: "Nour.Adel@example.com", phoneNumber: "+201000000001" },
} as unknown as AdminWithUserRow;

const profile = {
  id: "admin-1",
  firstName: "Nour",
  lastName: "Adel",
  email: "Nour.Adel@example.com",
  phoneNumber: "+201000000001",
  profileImageUrl: null,
  createdAt: "2026-08-21T10:00:00.000Z",
  updatedAt: null,
};

const setup = () => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = { transaction: vi.fn(async <T>(work: (client: Tx) => Promise<T>): Promise<T> => work(tx)) };
  const repository = {
    findByUserId: vi.fn(async (_userId: string, _client?: unknown): Promise<AdminWithUserRow | null> => adminRow),
    updateProfile: vi.fn(
      async (_userId: string, _changes: AdminProfileChanges, _client?: unknown): Promise<void> => undefined,
    ),
  };
  const accounts = {
    verifyPassword: vi.fn(async (_userId: string, _password: string): Promise<void> => undefined),
    updateContact: vi.fn(
      async (_userId: string, _changes: UserContactChanges, _client?: unknown): Promise<void> => undefined,
    ),
  };
  const service = new AdminsService(
    db as unknown as TransactionRunner,
    repository as unknown as AdminsRepository,
    accounts as unknown as AccountsService,
  );
  return { service, tx, db, repository, accounts };
};

describe("AdminsService", () => {
  describe("findProfileByUserId", () => {
    it("returns the mapped profile of that user's admin row", async () => {
      const { service, repository } = setup();

      expect(await service.findProfileByUserId("user-1")).toStrictEqual(profile);
      expect(repository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", undefined);
    });

    it("returns null when the user has no admin row", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      expect(await service.findProfileByUserId("user-1")).toBeNull();
    });

    it("returns null when the admin row comes without its user", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue({ ...adminRow, user: null } as AdminWithUserRow);

      expect(await service.findProfileByUserId("user-1")).toBeNull();
    });
  });

  describe("getProfile", () => {
    it("returns the caller's profile", async () => {
      const { service } = setup();

      expect(await service.getProfile("user-1")).toStrictEqual(profile);
    });

    it("throws AdminNotFoundError when the caller has no admin profile", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.getProfile("user-1")).rejects.toBeInstanceOf(AdminNotFoundError);
    });
  });

  describe("updateProfile", () => {
    it("writes only the sent profile fields with the transaction client, without a password check", async () => {
      const { service, tx, db, repository, accounts } = setup();

      const result = await service.updateProfile("user-1", { firstName: "Noura", profileImageUrl: null });

      expect(result).toStrictEqual(profile);
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(repository.updateProfile).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { firstName: "Noura", profileImageUrl: null },
        tx,
      );
      expect(repository.findByUserId).toHaveBeenLastCalledWith("user-1", tx);
      expect(accounts.verifyPassword).not.toHaveBeenCalled();
      expect(accounts.updateContact).not.toHaveBeenCalled();
    });

    it("checks the current password, then changes the email with its normalized form and clears its verified time", async () => {
      const { service, tx, repository, accounts } = setup();

      await service.updateProfile("user-1", { email: "New.Admin@Example.com", currentPassword: "Secret123!" });

      expect(accounts.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "Secret123!");
      expect(accounts.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { email: "New.Admin@Example.com", normalizedEmail: "new.admin@example.com", emailVerifiedAt: null },
        tx,
      );
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("checks the current password, then changes the phone and clears its verified time", async () => {
      const { service, tx, accounts } = setup();

      await service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "Secret123!" });

      expect(accounts.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "Secret123!");
      expect(accounts.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { phoneNumber: "+201009876543", phoneVerifiedAt: null },
        tx,
      );
    });

    it("changes nothing on the account when the email differs only in case and the phone is the same", async () => {
      const { service, accounts } = setup();

      await service.updateProfile("user-1", {
        email: "NOUR.ADEL@EXAMPLE.COM",
        phoneNumber: "+201000000001",
        currentPassword: "Secret123!",
      });

      expect(accounts.verifyPassword).toHaveBeenCalledOnce();
      expect(accounts.updateContact).not.toHaveBeenCalled();
    });

    it("throws InvalidCurrentPasswordError and opens no transaction when the current password is wrong", async () => {
      const { service, db, accounts, repository } = setup();
      accounts.verifyPassword.mockRejectedValue(new InvalidCurrentPasswordError());

      await expect(
        service.updateProfile("user-1", { email: "new@example.com", firstName: "Noura", currentPassword: "wrong" }),
      ).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(accounts.updateContact).not.toHaveBeenCalled();
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it.each([
      ["email", new EmailAlreadyExistsError()],
      ["phone", new PhoneNumberInUseError()],
    ])("rethrows a taken %s from the contact write, before the profile write", async (_name, error) => {
      const { service, accounts, repository } = setup();
      accounts.updateContact.mockRejectedValue(error);

      await expect(
        service.updateProfile("user-1", {
          email: "new@example.com",
          phoneNumber: "+201009876543",
          firstName: "Noura",
          currentPassword: "Secret123!",
        }),
      ).rejects.toBe(error);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("throws AdminNotFoundError and writes nothing when the caller has no admin profile", async () => {
      const { service, db, repository, accounts } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(
        service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "Secret123!" }),
      ).rejects.toBeInstanceOf(AdminNotFoundError);
      expect(accounts.verifyPassword).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("throws AdminNotFoundError inside the transaction when the profile is gone on the read back, so it rolls back", async () => {
      const { service, tx, repository } = setup();
      repository.findByUserId.mockResolvedValueOnce(adminRow).mockResolvedValueOnce(null);

      await expect(service.updateProfile("user-1", { firstName: "Noura" })).rejects.toBeInstanceOf(
        AdminNotFoundError,
      );
      expect(repository.findByUserId).toHaveBeenLastCalledWith("user-1", tx);
    });
  });
});
