import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { DriverAvailabilityService } from "../driver-availability.service.js";
import { DriverLocationsRepository } from "../driver-locations.repository.js";
import { DriverBusyError, DriverNotActiveError, LocationAlreadyRecordedError } from "../drivers.errors.js";
import { DriversRepository } from "../drivers.repository.js";
import type { DriverAvailabilityRow } from "../drivers.types.js";

const createdDrivers: { userId: string; driverId: string; cityId: string }[] = [];

const digits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const driversRepository = new DriversRepository(db);
const service = new DriverAvailabilityService(driversRepository, new DriverLocationsRepository(db));

const createDriver = async (
  state: Pick<DriverAvailabilityRow, "status" | "availabilityStatus">,
): Promise<{ userId: string; driverId: string }> => {
  const cityId = randomUUID();
  await db.orm.public.City.create({ id: cityId, name: `City ${cityId}` as Varchar<100>, country: "Egypt" as Varchar<100> });
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${digits(8)}`,
  });
  const driver = await driversRepository.createDriver({
    userId: user.id,
    firstName: "Omar",
    lastName: "Hassan",
    dateOfBirth: "1992-04-18",
    nationalId: digits(14),
    licenseNumber: `LIC-${digits(10)}`,
    licenseExpiryDate: "2027-08-30",
    workingCityId: cityId,
  });
  createdDrivers.push({ userId: user.id, driverId: driver.id, cityId });
  await db.orm.public.Driver.where({ id: driver.id }).updateAndCount(state);
  return { userId: user.id, driverId: driver.id };
};

const backendPid = async (tx: Tx): Promise<number> => {
  const [row] = await tx.query(
    db.raw.sql`SELECT pg_backend_pid() AS pid`.returnsRow({ pid: "pg/int4@1" }).build(),
  );
  if (!row) throw new Error("no backend pid");
  return row.pid;
};

const sessionsBlockedBy = async (pid: number): Promise<number> => {
  const [row] = await db.runtime().query(
    db.raw.sql`SELECT count(*)::int AS total FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`
      .returnsRow({ total: "pg/int4@1" })
      .build(),
  );
  return row?.total ?? 0;
};

// Commits `other` only once the driver's own request is waiting for the same row, so both race for real.
const raceAgainst = async <T>(other: (tx: Tx) => Promise<unknown>, request: () => Promise<T>) => {
  let racing: Promise<PromiseSettledResult<T>[]> = Promise.resolve([]);
  await db.transaction(async (tx) => {
    await other(tx);
    const pid = await backendPid(tx);
    racing = Promise.allSettled([request()]);
    await vi.waitFor(async () => expect(await sessionsBlockedBy(pid)).toBe(1), { timeout: 3000, interval: 20 });
  });
  const [result] = await racing;
  return result;
};

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const drivers = createdDrivers.splice(0);
  if (keepTestData) return;
  for (const { userId, driverId, cityId } of drivers) {
    await db.orm.public.DriverLocation.where({ driverId }).deleteAndCount();
    await db.orm.public.Driver.where({ id: driverId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
    await db.orm.public.City.where({ id: cityId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("DriverAvailabilityService (database)", () => {
  it.each(["available", "on_break", "offline"] as const)("lets an active driver go %s", async (availabilityStatus) => {
    const { userId } = await createDriver({ status: "active", availabilityStatus: "offline" });

    await service.setAvailability(userId, { availabilityStatus });

    expect(await service.getAvailability(userId)).toStrictEqual({ status: "active", availabilityStatus });
  });

  it.each([
    ["pending", "available"],
    ["pending", "on_break"],
    ["inactive", "available"],
    ["inactive", "on_break"],
  ] as const)("refuses to let a %s driver go %s", async (status, next) => {
    const { userId } = await createDriver({ status, availabilityStatus: "offline" });

    await expect(service.setAvailability(userId, { availabilityStatus: next })).rejects.toThrow(DriverNotActiveError);

    expect(await service.getAvailability(userId)).toStrictEqual({ status, availabilityStatus: "offline" });
  });

  it("changes only the caller's row", async () => {
    const caller = await createDriver({ status: "active", availabilityStatus: "offline" });
    const other = await createDriver({ status: "active", availabilityStatus: "offline" });

    await service.setAvailability(caller.userId, { availabilityStatus: "available" });

    expect(await service.getAvailability(other.userId)).toMatchObject({ availabilityStatus: "offline" });
  });

  it("refuses available when an admin deactivates the driver at the same moment", async () => {
    const { userId, driverId } = await createDriver({ status: "active", availabilityStatus: "offline" });

    const result = await raceAgainst(
      (tx) => driversRepository.setStatus(driverId, { status: "inactive" }, tx),
      () => service.setAvailability(userId, { availabilityStatus: "available" }),
    );

    expect(result).toMatchObject({ status: "rejected", reason: expect.any(DriverNotActiveError) });
    expect(await service.getAvailability(userId)).toStrictEqual({ status: "inactive", availabilityStatus: "offline" });
  });

  it("keeps busy when the system sets it while the driver goes offline", async () => {
    const { userId, driverId } = await createDriver({ status: "active", availabilityStatus: "available" });

    const result = await raceAgainst(
      (tx) => tx.orm.public.Driver.where({ id: driverId }).updateAndCount({ availabilityStatus: "busy" }),
      () => service.setAvailability(userId, { availabilityStatus: "offline" }),
    );

    expect(result).toMatchObject({ status: "rejected", reason: expect.any(DriverBusyError) });
    expect(await service.getAvailability(userId)).toMatchObject({ availabilityStatus: "busy" });
  });

  it("saves a position and refuses a second one with the same time", async () => {
    const { userId, driverId } = await createDriver({ status: "active", availabilityStatus: "available" });
    const location = { latitude: 30.0561, longitude: 31.2394, heading: 90, speed: 999.99, recordedAt: "2026-12-31T10:00:00.000Z" };

    await service.recordLocation(userId, location);
    await expect(service.recordLocation(userId, { ...location, latitude: 31 })).rejects.toThrow(LocationAlreadyRecordedError);

    const rows = await db.orm.public.DriverLocation.where({ driverId }).all();
    expect(rows.map((row) => [Number(row.latitude), Number(row.longitude), row.heading, Number(row.speed)])).toStrictEqual([
      [30.0561, 31.2394, 90, 999.99],
    ]);
    expect(new Date(`${rows[0]?.recordedAt.replace(" ", "T").replace("Z", "")}Z`).toISOString()).toBe(location.recordedAt);
  });
});
