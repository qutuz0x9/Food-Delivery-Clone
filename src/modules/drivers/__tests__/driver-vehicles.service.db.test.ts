import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type DbClient, type Tx } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { DriverVehiclesService } from "../driver-vehicles.service.js";
import { DriverVehicleNotFoundError, PlateNumberInUseError } from "../drivers.errors.js";
import { DriversRepository } from "../drivers.repository.js";
import type { NewVehicle } from "../drivers.types.js";

const createdDrivers: { userId: string; driverId: string; cityId: string }[] = [];

const digits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createDriver = async (): Promise<{ userId: string; driverId: string }> => {
  const cityId = randomUUID();
  await db.orm.public.City.create({ id: cityId, name: `City ${cityId}` as Varchar<100>, country: "Egypt" as Varchar<100> });
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `driver-${id}@example.com`,
    normalizedEmail: `driver-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${digits(8)}`,
  });
  const driver = await new DriversRepository(db).createDriver({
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
  return { userId: user.id, driverId: driver.id };
};

const motorcycle = (overrides: Partial<NewVehicle> = {}): NewVehicle => ({
  vehicleType: "motorcycle",
  brand: "Honda",
  model: "CB125",
  color: "Red",
  plateNumber: `M-${digits(10)}`,
  ...overrides,
});

const setup = () => {
  const repository = new DriversRepository(db);
  return { repository, service: new DriverVehiclesService(db, repository) };
};

// Holds the first insert until the second request is inside its own transaction, so both race for real.
const holdFirstInsertUntilBothArrive = (repository: DriversRepository): void => {
  const arrived = new Set<DbClient>();
  let release = (): void => undefined;
  const bothArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  const arrive = (client: DbClient): void => {
    arrived.add(client);
    if (arrived.size === 2) release();
  };

  const lockById = repository.lockById.bind(repository);
  vi.spyOn(repository, "lockById").mockImplementation(async (driverId: string, tx: Tx) => {
    arrive(tx);
    await lockById(driverId, tx);
  });
  const createVehicle = repository.createVehicle.bind(repository);
  vi.spyOn(repository, "createVehicle").mockImplementation(async (driverId, data, client = db) => {
    arrive(client);
    await bothArrived;
    return createVehicle(driverId, data, client);
  });
};

const vehiclesOf = async (driverId: string) => {
  const vehicles = await new DriversRepository(db).findVehicles(driverId);
  return vehicles.map(({ id, plateNumber, isActive, color }) => ({ id, plateNumber, isActive, color }));
};

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const drivers = createdDrivers.splice(0);
  if (keepTestData) return;
  for (const { userId, driverId, cityId } of drivers) {
    await db.orm.public.DriverVehicle.where({ driverId }).deleteAndCount();
    await db.orm.public.Driver.where({ id: driverId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
    await db.orm.public.City.where({ id: cityId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("DriverVehiclesService (database)", () => {
  it("keeps one active vehicle and lists it first", async () => {
    const { service } = setup();
    const { userId } = await createDriver();
    const first = await service.replaceActive(userId, motorcycle());
    const second = await service.replaceActive(userId, motorcycle({ vehicleType: "car" }));

    const vehicles = await service.list(userId);

    expect(vehicles.map((v) => [v.id, v.isActive])).toStrictEqual([
      [second.id, true],
      [first.id, false],
    ]);
  });

  it("turns the old row on again when the driver goes back to it", async () => {
    const { service } = setup();
    const { userId, driverId } = await createDriver();
    const bike = motorcycle();
    const first = await service.replaceActive(userId, bike);
    await service.replaceActive(userId, motorcycle({ vehicleType: "car" }));

    const back = await service.replaceActive(userId, { ...bike, color: undefined });

    expect(back).toMatchObject({ id: first.id, isActive: true, color: null });
    expect((await vehiclesOf(driverId)).map((v) => v.isActive)).toStrictEqual([true, false]);
  });

  it("keeps the old vehicle active when the new plate belongs to another driver", async () => {
    const { service } = setup();
    const owner = await createDriver();
    const thief = await createDriver();
    const taken = motorcycle();
    await service.replaceActive(owner.userId, taken);
    const mine = await service.replaceActive(thief.userId, motorcycle());

    await expect(service.replaceActive(thief.userId, taken)).rejects.toThrow(PlateNumberInUseError);

    expect(await vehiclesOf(thief.driverId)).toMatchObject([{ id: mine.id, isActive: true }]);
    expect(await vehiclesOf(owner.driverId)).toMatchObject([{ plateNumber: taken.plateNumber, isActive: true }]);
  });

  it("answers not found for another driver's vehicle and leaves it alone", async () => {
    const { service } = setup();
    const owner = await createDriver();
    const stranger = await createDriver();
    const vehicle = await service.replaceActive(owner.userId, motorcycle());

    await expect(service.update(stranger.userId, vehicle.id, { color: "Black" })).rejects.toThrow(
      DriverVehicleNotFoundError,
    );

    expect(await vehiclesOf(owner.driverId)).toMatchObject([{ color: "Red" }]);
  });

  it("updates only the sent fields, and refuses a plate that is taken", async () => {
    const { service } = setup();
    const { userId } = await createDriver();
    const first = await service.replaceActive(userId, motorcycle());
    const second = await service.replaceActive(userId, motorcycle());

    const updated = await service.update(userId, second.id, { color: "Black" });

    expect(updated).toStrictEqual({ ...second, color: "Black" });
    await expect(service.update(userId, second.id, { plateNumber: first.plateNumber })).rejects.toThrow(
      PlateNumberInUseError,
    );
  });

  it("lets two vehicles added at the same moment both succeed, with one active", async () => {
    const { service, repository } = setup();
    const { userId, driverId } = await createDriver();
    holdFirstInsertUntilBothArrive(repository);

    const results = await Promise.allSettled([
      service.replaceActive(userId, motorcycle()),
      service.replaceActive(userId, motorcycle()),
    ]);

    expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
    expect((await vehiclesOf(driverId)).map((v) => v.isActive)).toStrictEqual([true, false]);
  });
});
