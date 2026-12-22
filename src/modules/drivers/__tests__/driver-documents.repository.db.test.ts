import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { DriverDocumentsRepository } from "../driver-documents.repository.js";
import { DriversRepository, type NewDriver } from "../drivers.repository.js";
import { DOCUMENT_STATUSES } from "../drivers.types.js";

const repository = new DriverDocumentsRepository(db);
const driversRepository = new DriversRepository(db);

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createUser = async (tx: Tx): Promise<{ id: string; email: string; phoneNumber: string }> => {
  const id = randomUUID();
  const user = await tx.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${uniqueDigits(8)}`,
  });
  return { id: user.id, email: user.email, phoneNumber: user.phoneNumber };
};

const createCity = async (tx: Tx): Promise<{ id: string; name: string }> => {
  const name = `City ${randomUUID()}`;
  const city = await tx.orm.public.City.create({
    id: randomUUID(),
    name: name as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  return { id: city.id, name };
};

const newDriver = (userId: string, cityId: string, overrides: Partial<NewDriver> = {}): NewDriver => ({
  userId,
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  nationalId: uniqueDigits(14),
  licenseNumber: `LIC-${uniqueDigits(10)}`,
  licenseExpiryDate: "2027-08-30",
  workingCityId: cityId,
  ...overrides,
});

const createDriver = async (tx: Tx): Promise<string> => {
  const user = await createUser(tx);
  const city = await createCity(tx);
  const driver = await driversRepository.createDriver(newDriver(user.id, city.id), tx);
  return driver.id;
};

afterAll(async () => {
  await db.close();
});

describe("DriverDocumentsRepository (database)", () => {
  it("saves a document as submitted and not verified, with its key and expiry date", async () => {
    await withRollback(async (tx) => {
      const driverId = await createDriver(tx);

      const dated = await repository.create(driverId, { documentType: "passport", expiryDate: "2030-01-31" }, "a.pdf", tx);
      const undated = await repository.create(driverId, { documentType: "other" }, "b.pdf", tx);

      expect(dated).toMatchObject({
        driverId, documentType: "passport", fileUrl: "a.pdf", status: "submitted", expiryDate: "2030-01-31", verifiedAt: null,
      });
      expect(undated.expiryDate).toBeNull();
    });
  });

  it("lists and counts only the driver's own documents, newest first", async () => {
    await withRollback(async (tx) => {
      const driverId = await createDriver(tx);
      const otherId = await createDriver(tx);
      const old = await repository.create(driverId, { documentType: "passport" }, "old.pdf", tx);
      const recent = await repository.create(driverId, { documentType: "other" }, "recent.pdf", tx);
      await repository.create(otherId, { documentType: "other" }, "other.pdf", tx);
      await tx.orm.public.DriverDocument.where({ id: old.id }).updateAndCount({
        createdAt: "2020-01-01 00:00:00" as TimestampString<6>,
      });

      const documents = await repository.findByDriver(driverId, tx);

      expect(documents.map(({ id }) => id)).toStrictEqual([recent.id, old.id]);
      expect(await repository.count(driverId, tx)).toBe(2);
    });
  });

  it("deletes a document in every status except verified, and answers its key", async () => {
    await withRollback(async (tx) => {
      const driverId = await createDriver(tx);
      const deleted: Record<string, string | null> = {};

      for (const status of Object.values(DOCUMENT_STATUSES)) {
        const { id } = await repository.create(driverId, { documentType: "other" }, `${status}.pdf`, tx);
        await tx.orm.public.DriverDocument.where({ id }).updateAndCount({ status });
        deleted[status] = await repository.deleteUnlessVerified(driverId, id, tx);
      }

      expect(deleted).toStrictEqual({
        pending: "pending.pdf", submitted: "submitted.pdf", verified: null, rejected: "rejected.pdf", expired: "expired.pdf",
      });
      expect((await repository.findByDriver(driverId, tx)).map(({ status }) => status)).toStrictEqual(["verified"]);
    });
  });

  it("never finds or deletes a document through another driver", async () => {
    await withRollback(async (tx) => {
      const ownerId = await createDriver(tx);
      const intruderId = await createDriver(tx);
      const { id } = await repository.create(ownerId, { documentType: "passport" }, "a.pdf", tx);

      expect(await repository.exists(intruderId, id, tx)).toBe(false);
      expect(await repository.deleteUnlessVerified(intruderId, id, tx)).toBeNull();
      expect(await repository.exists(ownerId, id, tx)).toBe(true);
    });
  });

  it("locks and answers only the driver's own document", async () => {
    await withRollback(async (tx) => {
      const ownerId = await createDriver(tx);
      const intruderId = await createDriver(tx);
      const { id } = await repository.create(ownerId, { documentType: "passport" }, "a.pdf", tx);

      expect(await repository.lockOwned(ownerId, id, tx)).toMatchObject({ id, driverId: ownerId, status: "submitted" });
      expect(await repository.lockOwned(intruderId, id, tx)).toBeNull();
    });
  });

  it("changes the status and verifiedAt of one document only", async () => {
    await withRollback(async (tx) => {
      const driverId = await createDriver(tx);
      const sibling = await repository.create(driverId, { documentType: "other" }, "b.pdf", tx);
      const reviewed = await repository.create(driverId, { documentType: "passport" }, "a.pdf", tx);

      await repository.setStatus(reviewed.id, "verified", "2026-12-22 10:00:00" as TimestampString<6>, tx);

      const rows = await repository.findByDriver(driverId, tx);
      expect(rows.find(({ id }) => id === reviewed.id)?.status).toBe("verified");
      expect(rows.find(({ id }) => id === reviewed.id)?.verifiedAt).toContain("2026-12-22 10:00:00");
      expect(rows.find(({ id }) => id === sibling.id)).toMatchObject({ status: "submitted", verifiedAt: null });
    });
  });
});
