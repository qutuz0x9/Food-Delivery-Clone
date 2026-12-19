import { randomUUID } from "node:crypto";
import type { TimestampString } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { AdminsRepository } from "../admins.repository.js";

const repository = new AdminsRepository(db);

const createUser = async (tx: Tx): Promise<{ id: string; email: string; phoneNumber: string }> => {
  const id = randomUUID();
  const user = await tx.orm.identity.User.create({
    email: `Admin-${id}@Example.com`,
    normalizedEmail: `admin-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2010${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  return { id: user.id, email: user.email, phoneNumber: user.phoneNumber };
};

const createAdmin = async (userId: string, tx: Tx): Promise<string> => {
  const admin = await tx.orm.public.Admin.create({ id: randomUUID(), userId, firstName: "Nour", lastName: "Adel" });
  return admin.id;
};

const softDelete = async (userId: string, tx: Tx): Promise<void> => {
  await tx.orm.identity.User.where({ id: userId }).update({
    deletedAt: new Date().toISOString() as TimestampString<6>,
  });
};

afterAll(async () => {
  await db.close();
});

describe("AdminsRepository (database)", () => {
  describe("findByUserId", () => {
    it("returns the admin row with only the user's email and phone number", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);
        const adminId = await createAdmin(user.id, tx);

        const found = await repository.findByUserId(user.id, tx);

        expect(found).toMatchObject({ id: adminId, userId: user.id, firstName: "Nour", lastName: "Adel" });
        expect(found?.user).toStrictEqual({ email: user.email, phoneNumber: user.phoneNumber });
      });
    });

    it("returns only that user's admin row when several exist", async () => {
      await withRollback(async (tx) => {
        const first = await createUser(tx);
        const second = await createUser(tx);
        await createAdmin(first.id, tx);
        const secondAdminId = await createAdmin(second.id, tx);

        expect((await repository.findByUserId(second.id, tx))?.id).toBe(secondAdminId);
      });
    });

    it("returns null for a user with no admin row", async () => {
      await withRollback(async (tx) => {
        const user = await createUser(tx);

        expect(await repository.findByUserId(user.id, tx)).toBeNull();
      });
    });

    it("returns null when the admin's user is soft-deleted", async () => {
      await withRollback(async (tx) => {
        const deleted = await createUser(tx);
        const kept = await createUser(tx);
        await createAdmin(deleted.id, tx);
        await createAdmin(kept.id, tx);
        await softDelete(deleted.id, tx);

        expect(await repository.findByUserId(deleted.id, tx)).toBeNull();
        expect(await repository.findByUserId(kept.id, tx)).not.toBeNull();
      });
    });
  });

  describe("updateProfile", () => {
    it("writes the sent fields and updated_at for that admin only", async () => {
      await withRollback(async (tx) => {
        const target = await createUser(tx);
        const other = await createUser(tx);
        await createAdmin(target.id, tx);
        await createAdmin(other.id, tx);

        await repository.updateProfile(
          target.id,
          { firstName: "Noura", profileImageUrl: "https://cdn.example.com/a.jpg" },
          tx,
        );

        const updated = await repository.findByUserId(target.id, tx);
        const untouched = await repository.findByUserId(other.id, tx);
        expect(updated).toMatchObject({ firstName: "Noura", lastName: "Adel", profileImageUrl: "https://cdn.example.com/a.jpg" });
        expect(updated?.updatedAt).not.toBeNull();
        expect(untouched).toMatchObject({ firstName: "Nour", profileImageUrl: null, updatedAt: null });
      });
    });
  });
});
