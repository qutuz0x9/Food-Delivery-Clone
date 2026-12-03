import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { AccountsService, UserContactChanges } from "../../auth/index.js";
import { EmailAlreadyExistsError, InvalidCurrentPasswordError } from "../../auth/auth.errors.js";
import { CustomerNotFoundError } from "../customers.errors.js";
import type {
  CustomerProfileChanges,
  CustomersRepository,
  CustomerWithUserRow,
} from "../customers.repository.js";
import { CustomersService } from "../customers.service.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";

const profileRow = (
  overrides: Partial<CustomerWithUserRow> = {},
): CustomerWithUserRow =>
  ({
    id: "7d8c5e9a-8b2f-4c1a-9d72-123456789abc",
    userId: USER_ID,
    firstName: "John",
    lastName: "Doe",
    profileImageUrl: "https://cdn.example.com/profiles/7d8c5e9a.jpg",
    dateOfBirth: "1995-06-15",
    gender: "male",
    createdAt: "2024-01-15 10:30:00",
    updatedAt: null,
    user: {
      email: "john@example.com",
      phoneNumber: "+201234567890",
      emailVerifiedAt: "2024-01-16 08:00:00",
    },
    ...overrides,
  }) as CustomerWithUserRow;

const setup = (
  found: CustomerWithUserRow | null,
  updated: CustomerWithUserRow | null = found,
) => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = {
    transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const findProfileByUserId = vi.fn(
    async (
      _userId: string,
      client?: DbClient,
    ): Promise<CustomerWithUserRow | null> =>
      client === tx ? updated : found,
  );
  const updateProfile = vi.fn(
    async (
      _userId: string,
      _changes: CustomerProfileChanges,
      _client?: DbClient,
    ): Promise<void> => undefined,
  );
  const updateContact = vi.fn(
    async (
      _userId: string,
      _changes: UserContactChanges,
      _client?: DbClient,
    ): Promise<void> => undefined,
  );
  const verifyPassword = vi.fn(
    async (_userId: string, _password: string): Promise<void> => undefined,
  );
  const service = new CustomersService(
    db as unknown as TransactionRunner,
    { findProfileByUserId, updateProfile } as unknown as CustomersRepository,
    { updateContact, verifyPassword } as unknown as AccountsService,
  );
  return { service, tx, db, findProfileByUserId, updateProfile, updateContact, verifyPassword };
};

describe("CustomersService", () => {
  describe("getProfile", () => {
    it("returns the mapped profile of the caller", async () => {
      const { service, findProfileByUserId } = setup(profileRow());

      const profile = await service.getProfile(USER_ID);

      expect(findProfileByUserId).toHaveBeenCalledExactlyOnceWith(USER_ID);
      expect(profile).toStrictEqual({
        id: "7d8c5e9a-8b2f-4c1a-9d72-123456789abc",
        email: "john@example.com",
        firstName: "John",
        lastName: "Doe",
        phoneNumber: "+201234567890",
        profileImageUrl: "https://cdn.example.com/profiles/7d8c5e9a.jpg",
        dateOfBirth: "1995-06-15",
        gender: "male",
        emailVerified: true,
        createdAt: "2024-01-15T10:30:00.000Z",
      });
    });

    it("sets emailVerified to false when the email is not verified", async () => {
      const { service } = setup(
        profileRow({
          user: {
            email: "john@example.com",
            phoneNumber: "+201234567890",
            emailVerifiedAt: null,
          },
        }),
      );

      const profile = await service.getProfile(USER_ID);

      expect(profile.emailVerified).toBe(false);
    });

    it("throws CustomerNotFoundError when no profile is found", async () => {
      const { service, findProfileByUserId } = setup(null);

      await expect(service.getProfile(USER_ID)).rejects.toThrow(CustomerNotFoundError);
      expect(findProfileByUserId).toHaveBeenCalledExactlyOnceWith(USER_ID);
    });
  });

  describe("updateProfile", () => {
    it("clears the email verification when the email changes", async () => {
      const changed = profileRow({
        user: {
          email: "New.Mail@Example.com",
          phoneNumber: "+201234567890",
          emailVerifiedAt: null,
        },
      });
      const { service, tx, db, updateContact, updateProfile, verifyPassword } = setup(
        profileRow(),
        changed,
      );

      const profile = await service.updateProfile(USER_ID, {
        email: "New.Mail@Example.com",
        currentPassword: "StrongPassword123!",
      });

      expect(verifyPassword).toHaveBeenCalledExactlyOnceWith(USER_ID, "StrongPassword123!");
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(updateContact).toHaveBeenCalledExactlyOnceWith(
        USER_ID,
        {
          email: "New.Mail@Example.com",
          normalizedEmail: "new.mail@example.com",
          emailVerifiedAt: null,
        },
        tx,
      );
      expect(updateProfile).not.toHaveBeenCalled();
      expect(profile).toStrictEqual({
        id: "7d8c5e9a-8b2f-4c1a-9d72-123456789abc",
        email: "New.Mail@Example.com",
        firstName: "John",
        lastName: "Doe",
        phoneNumber: "+201234567890",
        profileImageUrl: "https://cdn.example.com/profiles/7d8c5e9a.jpg",
        dateOfBirth: "1995-06-15",
        gender: "male",
        emailVerified: false,
        createdAt: "2024-01-15T10:30:00.000Z",
      });
    });

    it("throws InvalidCurrentPasswordError and writes nothing when the current password is wrong", async () => {
      const { service, db, updateContact, updateProfile, verifyPassword } = setup(profileRow());
      verifyPassword.mockRejectedValueOnce(new InvalidCurrentPasswordError());

      await expect(
        service.updateProfile(USER_ID, {
          phoneNumber: "+201111111111",
          firstName: "Ann",
          currentPassword: "wrong-password",
        }),
      ).rejects.toThrow(InvalidCurrentPasswordError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(updateContact).not.toHaveBeenCalled();
      expect(updateProfile).not.toHaveBeenCalled();
    });

    it("writes nothing to users when the email and phone are the caller's own, in any letter case", async () => {
      const { service, tx, updateContact, updateProfile } = setup(profileRow());

      await service.updateProfile(USER_ID, {
        email: "JOHN@example.com",
        phoneNumber: "+201234567890",
        lastName: "Smith",
        currentPassword: "StrongPassword123!",
      });

      expect(updateContact).not.toHaveBeenCalled();
      expect(updateProfile).toHaveBeenCalledExactlyOnceWith(USER_ID, { lastName: "Smith" }, tx);
    });

    it("clears only the phone verification when only the phone changes", async () => {
      const { service, tx, updateContact } = setup(profileRow());

      await service.updateProfile(USER_ID, {
        phoneNumber: "+201111111111",
        currentPassword: "StrongPassword123!",
      });

      expect(updateContact).toHaveBeenCalledExactlyOnceWith(
        USER_ID,
        { phoneNumber: "+201111111111", phoneVerifiedAt: null },
        tx,
      );
    });

    it("clears both verifications in one write when the email and phone change together", async () => {
      const { service, tx, updateContact } = setup(profileRow());

      await service.updateProfile(USER_ID, {
        email: "ann@example.com",
        phoneNumber: "+201111111111",
        currentPassword: "StrongPassword123!",
      });

      expect(updateContact).toHaveBeenCalledExactlyOnceWith(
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
    });

    it("writes only the sent profile fields, null included, with no password check", async () => {
      const { service, tx, verifyPassword, updateContact, updateProfile } = setup(profileRow());

      await service.updateProfile(USER_ID, { firstName: "Ann", dateOfBirth: null });

      expect(verifyPassword).not.toHaveBeenCalled();
      expect(updateContact).not.toHaveBeenCalled();
      expect(updateProfile).toHaveBeenCalledExactlyOnceWith(
        USER_ID,
        { firstName: "Ann", dateOfBirth: null },
        tx,
      );
    });

    it("throws CustomerNotFoundError and writes nothing when the user is deleted", async () => {
      const { service, db, updateProfile } = setup(profileRow({ user: null }));

      await expect(service.updateProfile(USER_ID, { firstName: "Ann" })).rejects.toThrow(CustomerNotFoundError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(updateProfile).not.toHaveBeenCalled();
    });

    it("throws CustomerNotFoundError inside the transaction when the profile is gone after the writes", async () => {
      const { service, db, updateProfile } = setup(profileRow(), null);

      await expect(service.updateProfile(USER_ID, { firstName: "Ann" })).rejects.toThrow(CustomerNotFoundError);
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(updateProfile).toHaveBeenCalledTimes(1);
    });

    it("never writes the profile when the new email is taken", async () => {
      const { service, updateContact, updateProfile } = setup(profileRow());
      updateContact.mockRejectedValueOnce(new EmailAlreadyExistsError());

      await expect(
        service.updateProfile(USER_ID, {
          email: "taken@example.com",
          firstName: "Ann",
          currentPassword: "StrongPassword123!",
        }),
      ).rejects.toThrow(EmailAlreadyExistsError);
      expect(updateProfile).not.toHaveBeenCalled();
    });

    it("throws CustomerNotFoundError and writes nothing when no profile is found", async () => {
      const { service, db, updateContact, updateProfile } = setup(null);

      await expect(
        service.updateProfile(USER_ID, { firstName: "Ann" }),
      ).rejects.toThrow(CustomerNotFoundError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(updateContact).not.toHaveBeenCalled();
      expect(updateProfile).not.toHaveBeenCalled();
    });
  });
});
