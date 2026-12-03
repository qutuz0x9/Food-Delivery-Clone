import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type DbClient, type Tx } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { CitiesRepository } from "../../cities/cities.repository.js";
import { CitiesService } from "../../cities/cities.service.js";
import { CustomersRepository } from "../customers.repository.js";
import { DeliveryAddressesRepository, type DeliveryAddressRow } from "../delivery-addresses.repository.js";
import { DeliveryAddressesService } from "../delivery-addresses.service.js";

interface Created {
  readonly userId: string;
  readonly customerId: string;
  readonly cityId: string;
}

const created: Created[] = [];

const createCustomerWithCity = async (): Promise<Created> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2014${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  const customer = await db.orm.public.Customer.create({
    id: randomUUID(),
    userId: user.id,
    firstName: "John",
    lastName: "Doe",
  });
  const city = await db.orm.public.City.create({
    id: randomUUID(),
    name: `City ${id}` as Varchar<100>,
    country: "Egypt" as Varchar<100>,
  });
  const rows = { userId: user.id, customerId: customer.id, cityId: city.id };
  created.push(rows);
  return rows;
};

const createAddress = async (customerId: string, cityId: string, isDefault = false): Promise<string> => {
  const address = await db.orm.public.DeliveryAddress.create({
    id: randomUUID(),
    customerId,
    label: "Home",
    recipientName: "John Doe",
    phoneNumber: "+201234567890",
    streetAddress: "12 Nile Corniche St, Apt 5",
    cityId,
    state: null,
    postalCode: null,
    latitude: "30.044400" as DeliveryAddressRow["latitude"],
    longitude: "31.235700" as DeliveryAddressRow["longitude"],
    isDefault,
  });
  return address.id;
};

const defaultIdsOf = async (customerId: string): Promise<string[]> => {
  const rows = await db.orm.public.DeliveryAddress.where({ customerId, isDefault: true }).select("id").all();
  return rows.map((row) => row.id);
};

const setup = () => {
  const addressesRepository = new DeliveryAddressesRepository(db);
  const service = new DeliveryAddressesService(
    db,
    addressesRepository,
    new CustomersRepository(db),
    new CitiesService(new CitiesRepository(db)),
  );
  return { service, addressesRepository };
};

const holdFirstWriterUntilBothArrive = (repository: DeliveryAddressesRepository): void => {
  const arrived = new Set<DbClient>();
  let release = (): void => undefined;
  const bothArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  const arrive = (client: DbClient): void => {
    arrived.add(client);
    if (arrived.size === 2) release();
  };
  const lockCustomer = repository.lockCustomer.bind(repository);
  const clearDefault = repository.clearDefault.bind(repository);
  let held = false;
  vi.spyOn(repository, "lockCustomer").mockImplementation(async (customerId: string, tx: Tx) => {
    arrive(tx);
    await lockCustomer(customerId, tx);
  });
  vi.spyOn(repository, "clearDefault").mockImplementation(async (customerId: string, client: DbClient = db) => {
    arrive(client);
    await clearDefault(customerId, client);
    if (held) return;
    held = true;
    await bothArrived;
  });
};

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const rows = created.splice(0);
  if (keepTestData) return;
  for (const { userId, customerId, cityId } of rows) {
    await db.orm.public.DeliveryAddress.where({ customerId }).deleteAndCount();
    await db.orm.public.Customer.where({ id: customerId }).deleteAndCount();
    await db.orm.identity.User.where({ id: userId }).deleteAndCount();
    await db.orm.public.City.where({ id: cityId }).deleteAndCount();
  }
});

afterAll(async () => {
  await db.close();
});

describe("DeliveryAddressesService (database)", () => {
  describe("updateOne", () => {
    it("keeps exactly one default when two addresses are made default at the same moment", async () => {
      const { service, addressesRepository } = setup();
      const { userId, customerId, cityId } = await createCustomerWithCity();
      const oldDefault = await createAddress(customerId, cityId, true);
      const first = await createAddress(customerId, cityId);
      const second = await createAddress(customerId, cityId);
      holdFirstWriterUntilBothArrive(addressesRepository);

      const results = await Promise.allSettled([
        service.updateOne(userId, first, { isDefault: true }),
        service.updateOne(userId, second, { isDefault: true }),
      ]);
      const defaults = await defaultIdsOf(customerId);

      expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
      expect(defaults).toHaveLength(1);
      expect([first, second]).toContain(defaults[0]);
      expect(defaults).not.toContain(oldDefault);
    });

    it("rolls back clearing the old default when the address write fails", async () => {
      const { service, addressesRepository } = setup();
      const { userId, customerId, cityId } = await createCustomerWithCity();
      const oldDefault = await createAddress(customerId, cityId, true);
      const target = await createAddress(customerId, cityId);
      vi.spyOn(addressesRepository, "updateOwned").mockRejectedValueOnce(new Error("address write failed"));

      await expect(service.updateOne(userId, target, { isDefault: true })).rejects.toThrow("address write failed");

      expect(await defaultIdsOf(customerId)).toStrictEqual([oldDefault]);
    });
  });
});
