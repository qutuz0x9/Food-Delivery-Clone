import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { CitiesRepository } from "../../cities/cities.repository.js";
import { CitiesService } from "../../cities/cities.service.js";
import type { CustomersService } from "../../customers/index.js";
import { PlateNumberInUseError } from "../../drivers/drivers.errors.js";
import { NotADriverError } from "../auth.errors.js";
import { DriversRepository } from "../../drivers/drivers.repository.js";
import { DriversService } from "../../drivers/drivers.service.js";
import { AccountsService } from "../accounts.service.js";
import { AuthRepository } from "../auth.repository.js";
import { AuthService } from "../auth.service.js";
import { ROLE_NAMES } from "../auth.types.js";
import type { RegisterDriverInput } from "../auth.validation.js";
import { TokenService } from "../token.service.js";

const PASSWORD = "StrongPassword123!";
const createdEmails: string[] = [];
const createdCityIds: string[] = [];
let createdRoleId: string | null = null;

const uniqueDigits = (length: number): string => randomUUID().replace(/\D/g, "").padEnd(length, "7").slice(0, length);

const createCity = async (): Promise<string> => {
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${randomUUID()}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  createdCityIds.push(city.id);
  return city.id;
};

const registerInput = (cityId: string, plateNumber: string): RegisterDriverInput => {
  const email = `driver-${randomUUID()}@example.com`;
  createdEmails.push(email);
  return {
    email,
    password: PASSWORD,
    phoneNumber: `+2011${uniqueDigits(8)}`,
    firstName: "Omar",
    lastName: "Hassan",
    dateOfBirth: "1992-04-18",
    nationalId: uniqueDigits(14),
    licenseNumber: `LIC-${uniqueDigits(10)}`,
    licenseExpiryDate: "2027-08-30",
    workingCityId: cityId,
    vehicle: { vehicleType: "motorcycle", brand: "Honda", model: "CB125", plateNumber },
  };
};

const setup = () => {
  const driversRepository = new DriversRepository(db);
  const service = new AuthService(
    db,
    new AuthRepository(db),
    {} as unknown as CustomersService,
    new DriversService(
      db,
      driversRepository,
      new CitiesService(new CitiesRepository(db)),
      new AccountsService(db, new AuthRepository(db), new PasswordHasher()),
    ),
    new PasswordHasher(),
    new TokenService({ accessSecret: "test-access-secret-at-least-32-chars!!", accessTtlSeconds: 900, refreshTtlDays: 7 }),
  );
  return { service, driversRepository };
};

const rowsFor = async (email: string) => {
  const user = await db.orm.identity.User.where({ normalizedEmail: email }).first();
  if (!user) return { user: null, roles: 0, driver: null };
  const roles = await db.orm.identity.UserRole.where({ userId: user.id }).all();
  const driver = await db.orm.public.Driver.where({ userId: user.id }).first();
  return { user, roles: roles.length, driver };
};

beforeAll(async () => {
  assertTestDatabase();
  const existing = await db.orm.identity.Role.where({ normalizedName: "DRIVER" }).first();
  if (!existing) {
    const role = await db.orm.identity.Role.create({ name: ROLE_NAMES.driver, normalizedName: "DRIVER" });
    createdRoleId = role.id;
  }
});

afterEach(async () => {
  const emails = createdEmails.splice(0);
  const cityIds = createdCityIds.splice(0);
  vi.restoreAllMocks();
  if (keepTestData) return;
  for (const email of emails) {
    const user = await db.orm.identity.User.where({ normalizedEmail: email }).first();
    if (!user) continue;
    const driver = await db.orm.public.Driver.where({ userId: user.id }).first();
    if (driver) {
      await db.orm.public.DriverVehicle.where({ driverId: driver.id }).deleteAndCount();
      await db.orm.public.Driver.where({ id: driver.id }).deleteAndCount();
    }
    await db.orm.identity.RefreshToken.where({ userId: user.id }).deleteAndCount();
    await db.orm.identity.UserRole.where({ userId: user.id }).deleteAndCount();
    await db.orm.identity.User.where({ id: user.id }).deleteAndCount();
  }
  for (const id of cityIds) await db.orm.public.City.where({ id }).deleteAndCount();
});

afterAll(async () => {
  if (createdRoleId !== null && !keepTestData) await db.orm.identity.Role.where({ id: createdRoleId }).deleteAndCount();
  await db.close();
});

describe("AuthService (database)", () => {
  describe("registerDriver", () => {
    it("commits the user, the Driver role, the pending driver and the active vehicle together", async () => {
      const { service } = setup();
      const input = registerInput(await createCity(), `P-${uniqueDigits(10)}`);

      const result = await service.registerDriver(input);

      const rows = await rowsFor(input.email);
      expect(rows.roles).toBe(1);
      expect(rows.driver).toMatchObject({ id: result.driver.id, status: "pending", availabilityStatus: "offline" });
      expect(result.driver.vehicle).toMatchObject({ plateNumber: input.vehicle.plateNumber, isActive: true });
    });

    it("rolls back the user, the role and the driver when the plate number is already taken", async () => {
      const { service } = setup();
      const cityId = await createCity();
      const plate = `P-${uniqueDigits(10)}`;
      await service.registerDriver(registerInput(cityId, plate));
      const second = registerInput(cityId, plate);

      await expect(service.registerDriver(second)).rejects.toBeInstanceOf(PlateNumberInUseError);

      expect(await rowsFor(second.email)).toStrictEqual({ user: null, roles: 0, driver: null });
    });

    it("rolls back every row when a late write fails for any reason", async () => {
      const { service, driversRepository } = setup();
      vi.spyOn(driversRepository, "createVehicle").mockRejectedValueOnce(new Error("vehicle write failed"));
      const input = registerInput(await createCity(), `P-${uniqueDigits(10)}`);

      await expect(service.registerDriver(input)).rejects.toThrow("vehicle write failed");

      expect(await rowsFor(input.email)).toStrictEqual({ user: null, roles: 0, driver: null });
    });
  });

  describe("loginDriver", () => {
    it("logs a just-registered pending driver in with the real password hash", async () => {
      const { service } = setup();
      const input = registerInput(await createCity(), `P-${uniqueDigits(10)}`);
      await service.registerDriver(input);

      const result = await service.loginDriver({ email: input.email.toUpperCase(), password: PASSWORD }, { ipAddress: null });

      expect(result.driver.status).toBe("pending");
      const rows = await rowsFor(input.email);
      const tokens = await db.orm.identity.RefreshToken.where({ userId: rows.user?.id ?? "" }).all();
      expect(tokens).toHaveLength(1);
      expect(tokens[0]?.tokenHash).not.toBe(result.refreshToken.token);
    });
  });

  describe("refreshDriver", () => {
    it("rotates a driver's token: the old row is revoked and linked to the new one", async () => {
      const { service } = setup();
      const input = registerInput(await createCity(), `P-${uniqueDigits(10)}`);
      await service.registerDriver(input);
      const login = await service.loginDriver({ email: input.email, password: PASSWORD }, { ipAddress: null });

      const result = await service.refreshDriver(login.refreshToken.token, { ipAddress: null });

      const { user } = await rowsFor(input.email);
      const tokens = await db.orm.identity.RefreshToken.where({ userId: user?.id ?? "" }).all();
      const old = tokens.find((token) => token.id !== result.refreshToken.id);
      expect(tokens).toHaveLength(2);
      expect(old?.revokedReason).toBe("rotated");
      expect(old?.replacedByToken).toBe(result.refreshToken.id);
    });

    it("answers 403 for a token whose user has no driver profile, and leaves the token live", async () => {
      const { service } = setup();
      const input = registerInput(await createCity(), `P-${uniqueDigits(10)}`);
      await service.registerDriver(input);
      const login = await service.loginDriver({ email: input.email, password: PASSWORD }, { ipAddress: null });
      const user = await db.orm.identity.User.where({ normalizedEmail: input.email }).first();
      await db.orm.public.DriverVehicle.where({ driverId: login.driver.id }).deleteAndCount();
      await db.orm.public.Driver.where({ userId: user?.id ?? "" }).deleteAndCount();

      await expect(service.refreshDriver(login.refreshToken.token, { ipAddress: null })).rejects.toBeInstanceOf(
        NotADriverError,
      );

      const tokens = await db.orm.identity.RefreshToken.where({ userId: user?.id ?? "" }).all();
      expect(tokens).toHaveLength(1);
      expect(tokens[0]?.revokedAt).toBeNull();
    });
  });
});
