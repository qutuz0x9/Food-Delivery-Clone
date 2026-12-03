import { describe, expect, it, vi } from "vitest";
import type { PasswordHasher } from "../../../common/password-hasher.js";
import type { DbClient, Tx } from "../../../prisma/db.js";
import { AccountsService } from "../accounts.service.js";
import { InvalidCurrentPasswordError, PhoneNumberInUseError } from "../auth.errors.js";
import type { AuthRepository, UserRow } from "../auth.repository.js";
import type { RevokedReason, UserContactChanges, VerificationChannel } from "../auth.types.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";

const user = { id: USER_ID, passwordHash: "scrypt$salt$hash" } as UserRow;

const setup = (found: UserRow | null = user, passwordMatches = true) => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const authRepository = {
    findUserById: vi.fn(async (_id: string): Promise<UserRow | null> => found),
    updateContact: vi.fn(
      async (_userId: string, _changes: UserContactChanges, _client?: DbClient): Promise<void> => undefined,
    ),
    deleteVerificationCodes: vi.fn(
      async (_userId: string, _channels: readonly VerificationChannel[], _client?: DbClient): Promise<void> =>
        undefined,
    ),
    revokeAllRefreshTokens: vi.fn(
      async (_userId: string, _reason: RevokedReason, _client?: DbClient): Promise<number> => 2,
    ),
  };
  const hasher = {
    verify: vi.fn(async (_password: string, _storedHash: string | null): Promise<boolean> => passwordMatches),
  };
  const service = new AccountsService(
    authRepository as unknown as AuthRepository,
    hasher as unknown as PasswordHasher,
  );
  return { service, tx, authRepository, hasher };
};

describe("AccountsService", () => {
  describe("verifyPassword", () => {
    it("passes when the password matches the stored hash", async () => {
      const { service, hasher } = setup();

      await service.verifyPassword(USER_ID, "StrongPassword123!");

      expect(hasher.verify).toHaveBeenCalledExactlyOnceWith("StrongPassword123!", "scrypt$salt$hash");
    });

    it("throws InvalidCurrentPasswordError when the password is wrong", async () => {
      const { service } = setup(user, false);

      await expect(service.verifyPassword(USER_ID, "wrong")).rejects.toThrow(InvalidCurrentPasswordError);
    });

    it("throws InvalidCurrentPasswordError when the user no longer exists", async () => {
      const { service, hasher } = setup(null, false);

      await expect(service.verifyPassword(USER_ID, "StrongPassword123!")).rejects.toThrow(
        InvalidCurrentPasswordError,
      );
      expect(hasher.verify).toHaveBeenCalledExactlyOnceWith("StrongPassword123!", null);
    });
  });

  describe("updateContact", () => {
    it("writes the email, deletes only the pending email code and revokes every session in the transaction", async () => {
      const { service, tx, authRepository } = setup();
      const changes: UserContactChanges = {
        email: "ann@example.com",
        normalizedEmail: "ann@example.com",
        emailVerifiedAt: null,
      };

      await service.updateContact(USER_ID, changes, tx);

      expect(authRepository.updateContact).toHaveBeenCalledExactlyOnceWith(USER_ID, changes, tx);
      expect(authRepository.deleteVerificationCodes).toHaveBeenCalledExactlyOnceWith(USER_ID, ["email"], tx);
      expect(authRepository.revokeAllRefreshTokens).toHaveBeenCalledExactlyOnceWith(USER_ID, "contact_changed", tx);
    });

    it("deletes the pending codes of both channels when the email and phone change", async () => {
      const { service, tx, authRepository } = setup();

      await service.updateContact(
        USER_ID,
        {
          email: "ann@example.com",
          normalizedEmail: "ann@example.com",
          emailVerifiedAt: null,
          phoneNumber: "+201111111111",
          phoneVerifiedAt: null,
        },
        tx,
      );

      expect(authRepository.deleteVerificationCodes).toHaveBeenCalledExactlyOnceWith(USER_ID, ["email", "phone"], tx);
    });

    it("revokes no session and deletes no code when the new phone number is taken", async () => {
      const { service, tx, authRepository } = setup();
      authRepository.updateContact.mockRejectedValueOnce(new PhoneNumberInUseError());

      await expect(
        service.updateContact(USER_ID, { phoneNumber: "+201111111111", phoneVerifiedAt: null }, tx),
      ).rejects.toThrow(PhoneNumberInUseError);
      expect(authRepository.deleteVerificationCodes).not.toHaveBeenCalled();
      expect(authRepository.revokeAllRefreshTokens).not.toHaveBeenCalled();
    });
  });
});
