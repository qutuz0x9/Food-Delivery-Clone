import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrivateFileStorage } from "../../../common/storage/file-storage.js";
import type { UploadedFile } from "../../../middlewares/upload-file.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { DriverDocumentsRepository } from "../driver-documents.repository.js";
import { DriverDocumentsService } from "../driver-documents.service.js";
import { DriverPictureService } from "../driver-picture.service.js";
import { DriversRepository } from "../drivers.repository.js";

const createdUserIds: string[] = [];
const createdCityIds: string[] = [];

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createDriver = async (): Promise<{ userId: string; driverId: string }> => {
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${uniqueDigits(8)}`,
  });
  createdUserIds.push(user.id);
  const driver = await new DriversRepository(db).createDriver({
    userId: user.id,
    firstName: "Omar",
    lastName: "Hassan",
    dateOfBirth: "1992-04-18",
    nationalId: uniqueDigits(14),
    licenseNumber: `LIC-${uniqueDigits(10)}`,
    licenseExpiryDate: "2027-08-30",
    workingCityId: city.id,
  });
  return { userId: user.id, driverId: driver.id };
};

class MemoryStorage implements PrivateFileStorage {
  readonly keys = new Set<string>();

  async put(key: string): Promise<void> {
    this.keys.add(key);
  }

  async delete(key: string): Promise<void> {
    this.keys.delete(key);
  }

  async signedUrl(key: string): Promise<string> {
    return `signed:${key}`;
  }
}

const file: UploadedFile = { body: Buffer.from("bytes"), contentType: "image/png", extension: "png" };

const setup = () => {
  const files = new MemoryStorage();
  const driversRepository = new DriversRepository(db);
  const documentsService = new DriverDocumentsService(db, driversRepository, new DriverDocumentsRepository(db), files);
  const pictureService = new DriverPictureService(db, driversRepository, files);
  return { files, documentsService, pictureService };
};

const documentsOf = (driverId: string) => db.orm.public.DriverDocument.where({ driverId }).all();

const releaseTogether = (files: MemoryStorage, uploads: number): void => {
  const put = files.put.bind(files);
  const allStored = Promise.withResolvers<void>();
  let stored = 0;
  vi.spyOn(files, "put").mockImplementation(async (key) => {
    await put(key);
    stored += 1;
    if (stored === uploads) allStored.resolve();
    await allStored.promise;
  });
};

const waitUntilAQueryIsBlocked = async (): Promise<void> => {
  await vi.waitFor(async () => {
    const plan = db.raw.sql`
      SELECT count(*)::int AS blocked FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%driver_documents%'
    `
      .returnsRow({ blocked: "pg/int4@1" })
      .build();
    const [row] = await db.runtime().query(plan);
    expect(row?.blocked).toBeGreaterThan(0);
  });
};

const openConnections = async (count: number): Promise<void> => {
  await Promise.all(Array.from({ length: count }, () => db.orm.public.City.first()));
};

beforeAll(async () => {
  assertTestDatabase();
  await openConnections(5);
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  const cityIds = createdCityIds.splice(0);
  vi.restoreAllMocks();
  if (keepTestData) return;
  for (const userId of userIds) {
    const driver = await db.orm.public.Driver.where({ userId }).first();
    if (driver) await db.orm.public.DriverDocument.where({ driverId: driver.id }).deleteAndCount();
    await db.orm.public.Driver.where({ userId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
  }
  for (const id of cityIds) await db.orm.public.City.where({ id }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("DriverDocumentsService (database)", () => {
  it("keeps a document, and its file, that an admin verifies while the driver deletes it", async () => {
    const { files, documentsService } = setup();
    const { userId, driverId } = await createDriver();
    const { id } = await documentsService.upload(userId, file, { documentType: "national_id" });
    let removal: Promise<PromiseSettledResult<void>[]> | undefined;

    await db.transaction(async (tx) => {
      await tx.orm.public.DriverDocument.where({ id }).updateAndCount({ status: "verified" });
      removal = Promise.allSettled([documentsService.remove(userId, id)]);
      await waitUntilAQueryIsBlocked();
    });

    expect(await removal).toMatchObject([{ status: "rejected", reason: { code: "DRIVER_DOCUMENT_VERIFIED" } }]);
    expect(await documentsOf(driverId)).toMatchObject([{ id, status: "verified" }]);
    expect(files.keys.size).toBe(1);
  });

  it("lets exactly one of several uploads take the 20th place, and keeps no file of the others", async () => {
    const { files, documentsService } = setup();
    const { userId, driverId } = await createDriver();
    for (let count = 0; count < 19; count += 1) await documentsService.upload(userId, file, { documentType: "other" });
    releaseTogether(files, 5);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => documentsService.upload(userId, file, { documentType: "other" })),
    );

    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(4);
    for (const { reason } of rejected) expect(reason).toMatchObject({ code: "DRIVER_DOCUMENT_LIMIT_REACHED" });
    expect((await documentsOf(driverId)).map((row) => row.fileUrl).toSorted()).toStrictEqual([...files.keys].toSorted());
    expect(files.keys.size).toBe(20);
  });

  it("answers 404 for another driver's document, verified or not, and removes nothing", async () => {
    const { files, documentsService } = setup();
    const owner = await createDriver();
    const intruder = await createDriver();
    const submitted = await documentsService.upload(owner.userId, file, { documentType: "passport" });
    const verified = await documentsService.upload(owner.userId, file, { documentType: "national_id" });
    await db.orm.public.DriverDocument.where({ id: verified.id }).updateAndCount({ status: "verified" });

    const results = await Promise.allSettled([
      documentsService.remove(intruder.userId, submitted.id),
      documentsService.remove(intruder.userId, verified.id),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { code: "DRIVER_DOCUMENT_NOT_FOUND" } });
    }
    expect(await documentsOf(owner.driverId)).toHaveLength(2);
    expect(files.keys.size).toBe(2);
    expect(await documentsService.list(intruder.userId)).toStrictEqual([]);
  });
});

describe("DriverPictureService (database)", () => {
  it("leaves only the file the row points at when several pictures are uploaded at once", async () => {
    const { files, pictureService } = setup();
    const { userId } = await createDriver();
    await pictureService.replace(userId, file);
    releaseTogether(files, 5);

    await Promise.all(Array.from({ length: 5 }, () => pictureService.replace(userId, file)));

    const driver = await db.orm.public.Driver.where({ userId }).first();
    expect([...files.keys]).toStrictEqual([driver?.profileImageUrl]);
  });
});
