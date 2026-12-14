import { randomUUID } from "node:crypto";
import type { TimestampString, Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { DeliveryAddressesRepository } from "../delivery-addresses.repository.js";
import type { DeliveryAddressRow } from "../delivery-addresses.types.js";

const repository = new DeliveryAddressesRepository(db);

const createCustomer = async (tx: Tx): Promise<string> => {
  const id = randomUUID();
  const user = await tx.orm.identity.User.create({
    email: `user-${id}@example.com`,
    normalizedEmail: `user-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2013${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  const customer = await tx.orm.public.Customer.create({
    id: randomUUID(),
    userId: user.id,
    firstName: "John",
    lastName: "Doe",
  });
  return customer.id;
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

const createAddress = async (
  tx: Tx,
  customerId: string,
  cityId: string,
  isDefault = false,
): Promise<DeliveryAddressRow> =>
  tx.orm.public.DeliveryAddress.create({
    id: randomUUID(),
    customerId,
    label: "Home",
    recipientName: "John Doe",
    phoneNumber: "+201234567890",
    streetAddress: "12 Nile Corniche St, Apt 5",
    cityId,
    state: "Cairo Governorate",
    postalCode: "11511",
    latitude: "30.044400" as DeliveryAddressRow["latitude"],
    longitude: "31.235700" as DeliveryAddressRow["longitude"],
    isDefault,
  });

const readAddress = async (tx: Tx, id: string): Promise<DeliveryAddressRow | null> =>
  tx.orm.public.DeliveryAddress.where({ id }).first();

afterAll(async () => {
  await db.close();
});

const setCreatedAt = async (tx: Tx, id: string, createdAt: string): Promise<void> => {
  await tx.orm.public.DeliveryAddress.where({ id }).update({ createdAt: createdAt as TimestampString<6> });
};

describe("DeliveryAddressesRepository (database)", () => {
  describe("create", () => {
    it("stores every field for the customer, with no updated_at", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const data = {
          customerId,
          label: "Work",
          recipientName: "Jane Doe",
          phoneNumber: "+201098765432",
          streetAddress: "45 Tahrir Square",
          cityId: city.id,
          state: null,
          postalCode: "11512",
          latitude: -33.8688,
          longitude: 151.2093,
          isDefault: true,
        };

        const { id } = await repository.create(data, tx);

        expect(await readAddress(tx, id)).toStrictEqual({
          ...data,
          id,
          latitude: "-33.868800",
          longitude: "151.209300",
          createdAt: expect.any(String),
          updatedAt: null,
        });
      });
    });
  });

  describe("countOwned", () => {
    it("counts only the customer's addresses", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const otherId = await createCustomer(tx);
        const city = await createCity(tx);
        await createAddress(tx, customerId, city.id);
        await createAddress(tx, customerId, city.id);
        await createAddress(tx, otherId, city.id);

        expect(await repository.countOwned(customerId, tx)).toBe(2);
      });
    });

    it("returns 0 for a customer with no addresses", async () => {
      await withRollback(async (tx) => {
        expect(await repository.countOwned(await createCustomer(tx), tx)).toBe(0);
      });
    });
  });

  describe("findAllOwned", () => {
    it("returns the default first, then the newest, each with its city", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const middle = await createAddress(tx, customerId, city.id);
        const oldestDefault = await createAddress(tx, customerId, city.id, true);
        const newest = await createAddress(tx, customerId, city.id);
        await setCreatedAt(tx, oldestDefault.id, "2026-01-01 00:00:00");
        await setCreatedAt(tx, middle.id, "2026-01-02 00:00:00");
        await setCreatedAt(tx, newest.id, "2026-01-03 00:00:00");

        const found = await repository.findAllOwned(customerId, tx);

        expect(found.map((address) => address.id)).toStrictEqual([oldestDefault.id, newest.id, middle.id]);
        expect(found[0]?.city).toStrictEqual({ id: city.id, name: city.name, country: "Egypt" });
      });
    });

    it("leaves out another customer's addresses", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const otherId = await createCustomer(tx);
        const city = await createCity(tx);
        const own = await createAddress(tx, customerId, city.id);
        await createAddress(tx, otherId, city.id);

        const found = await repository.findAllOwned(customerId, tx);

        expect(found.map((address) => address.id)).toStrictEqual([own.id]);
      });
    });

    it("returns an empty list for a customer with no addresses", async () => {
      await withRollback(async (tx) => {
        expect(await repository.findAllOwned(await createCustomer(tx), tx)).toStrictEqual([]);
      });
    });
  });

  describe("findOwned", () => {
    it("returns the customer's address with its city", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, customerId, city.id);

        const found = await repository.findOwned(customerId, address.id, tx);

        expect(found).toMatchObject({ id: address.id, customerId, label: "Home" });
        expect(found?.city).toStrictEqual({ id: city.id, name: city.name, country: "Egypt" });
      });
    });

    it("returns null for another customer's address", async () => {
      await withRollback(async (tx) => {
        const owner = await createCustomer(tx);
        const caller = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, owner, city.id);

        expect(await repository.findOwned(caller, address.id, tx)).toBeNull();
      });
    });

    it("returns null for an unknown address id", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);

        expect(await repository.findOwned(customerId, randomUUID(), tx)).toBeNull();
      });
    });
  });

  describe("updateOwned", () => {
    it("updates only the given columns, stores the coordinates and sets updated_at", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, customerId, city.id);

        const count = await repository.updateOwned(
          customerId,
          address.id,
          { label: "Office", latitude: -33.8688, longitude: 151.2093, postalCode: null },
          tx,
        );
        const saved = await readAddress(tx, address.id);

        expect(count).toBe(1);
        expect(saved).toMatchObject({
          label: "Office",
          latitude: "-33.868800",
          longitude: "151.209300",
          postalCode: null,
          recipientName: "John Doe",
          streetAddress: "12 Nile Corniche St, Apt 5",
          state: "Cairo Governorate",
          isDefault: false,
        });
        expect(saved?.updatedAt).not.toBeNull();
      });
    });

    it("updates nothing and returns 0 for another customer's address", async () => {
      await withRollback(async (tx) => {
        const owner = await createCustomer(tx);
        const caller = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, owner, city.id);

        const count = await repository.updateOwned(caller, address.id, { label: "Hacked" }, tx);
        const saved = await readAddress(tx, address.id);

        expect(count).toBe(0);
        expect(saved?.label).toBe("Home");
        expect(saved?.updatedAt).toBeNull();
      });
    });
  });

  describe("clearDefault", () => {
    it("clears the customer's default and leaves another customer's default alone", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const otherId = await createCustomer(tx);
        const city = await createCity(tx);
        const own = await createAddress(tx, customerId, city.id, true);
        const others = await createAddress(tx, otherId, city.id, true);

        await repository.clearDefault(customerId, tx);

        expect(await readAddress(tx, own.id)).toMatchObject({ isDefault: false });
        expect((await readAddress(tx, own.id))?.updatedAt).not.toBeNull();
        expect(await readAddress(tx, others.id)).toMatchObject({ isDefault: true, updatedAt: null });
      });
    });

    it("leaves non-default addresses untouched", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const plain = await createAddress(tx, customerId, city.id);

        await repository.clearDefault(customerId, tx);

        expect(await readAddress(tx, plain.id)).toMatchObject({ isDefault: false, updatedAt: null });
      });
    });
  });

  describe("deleteOwned", () => {
    it("deletes the customer's address and returns 1", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, customerId, city.id);
        const kept = await createAddress(tx, customerId, city.id);

        const count = await repository.deleteOwned(customerId, address.id, tx);

        expect(count).toBe(1);
        expect(await readAddress(tx, address.id)).toBeNull();
        expect(await readAddress(tx, kept.id)).not.toBeNull();
      });
    });

    it("deletes nothing and returns 0 for another customer's address", async () => {
      await withRollback(async (tx) => {
        const owner = await createCustomer(tx);
        const caller = await createCustomer(tx);
        const city = await createCity(tx);
        const address = await createAddress(tx, owner, city.id);

        const count = await repository.deleteOwned(caller, address.id, tx);

        expect(count).toBe(0);
        expect(await readAddress(tx, address.id)).not.toBeNull();
      });
    });
  });

  describe("lockCustomer", () => {
    it("locks the customer row inside a transaction without an error", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);

        await expect(repository.lockCustomer(customerId, tx)).resolves.toBeUndefined();
      });
    });
  });

  describe("one default per customer", () => {
    it("rejects a second default address for the same customer", async () => {
      await withRollback(async (tx) => {
        const customerId = await createCustomer(tx);
        const city = await createCity(tx);
        await createAddress(tx, customerId, city.id, true);

        await expect(createAddress(tx, customerId, city.id, true)).rejects.toMatchObject({
          sqlState: "23505",
          constraint: expect.stringMatching(/^delivery_addresses_one_default_per_customer/),
        });
      });
    });
  });
});
