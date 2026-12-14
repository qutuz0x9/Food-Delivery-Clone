import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { CitiesService } from "../../cities/index.js";
import {
  CustomerNotFoundError,
  DeliveryAddressLimitError,
  DeliveryAddressNotFoundError,
  DeliveryCityNotAvailableError,
} from "../customers.errors.js";
import type { CustomerRow, CustomersRepository } from "../customers.repository.js";
import type { DeliveryAddressesRepository } from "../delivery-addresses.repository.js";
import { DeliveryAddressesService } from "../delivery-addresses.service.js";
import type {
  DeliveryAddressChanges,
  DeliveryAddressRow,
  DeliveryAddressWithCityRow,
  NewDeliveryAddress,
} from "../delivery-addresses.types.js";
import type { CreateDeliveryAddressInput } from "../delivery-addresses.validation.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const CUSTOMER_ID = "7d8c5e9a-8b2f-4c1a-9d72-123456789abc";
const ADDRESS_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const CREATED_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const NEW_CITY_ID = "8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

const addressRow = (overrides: Partial<DeliveryAddressWithCityRow> = {}): DeliveryAddressWithCityRow =>
  ({
    id: ADDRESS_ID,
    customerId: CUSTOMER_ID,
    label: "Home",
    recipientName: "John Doe",
    phoneNumber: "+201234567890",
    streetAddress: "12 Nile Corniche St, Apt 5",
    cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
    state: "Cairo Governorate",
    postalCode: "11511",
    latitude: "30.044400",
    longitude: "31.235700",
    isDefault: false,
    createdAt: "2024-01-15 10:30:00",
    updatedAt: null,
    city: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
    ...overrides,
  }) as DeliveryAddressWithCityRow;

const createInput = (overrides: Partial<CreateDeliveryAddressInput> = {}): CreateDeliveryAddressInput => ({
  label: "Work",
  recipientName: "John Doe",
  phoneNumber: "+201234567890",
  streetAddress: "45 Tahrir Square",
  cityId: NEW_CITY_ID,
  state: null,
  postalCode: null,
  latitude: 30.0455,
  longitude: 31.236,
  isDefault: false,
  ...overrides,
});

interface SetupOptions {
  readonly customer?: CustomerRow | null;
  readonly found?: DeliveryAddressWithCityRow | null;
  readonly updated?: DeliveryAddressWithCityRow | null;
  readonly updatedCount?: number;
  readonly deletedCount?: number;
  readonly cityActive?: boolean;
  readonly addressCount?: number;
  readonly owned?: DeliveryAddressWithCityRow[];
}

const setup = ({
  customer = { id: CUSTOMER_ID, userId: USER_ID } as CustomerRow,
  found = addressRow(),
  updated = found,
  updatedCount = 1,
  deletedCount = 1,
  cityActive = true,
  addressCount = 1,
  owned = [],
}: SetupOptions = {}) => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = {
    transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)),
  };
  const findByUserId = vi.fn(async (_userId: string): Promise<CustomerRow | null> => customer);
  const findOwned = vi.fn(
    async (_customerId: string, _addressId: string, client?: DbClient): Promise<DeliveryAddressWithCityRow | null> =>
      client === tx ? updated : found,
  );
  const lockCustomer = vi.fn(async (_customerId: string, _tx: Tx): Promise<void> => undefined);
  const clearDefault = vi.fn(async (_customerId: string, _client?: DbClient): Promise<void> => undefined);
  const updateOwned = vi.fn(
    async (
      _customerId: string,
      _addressId: string,
      _changes: DeliveryAddressChanges,
      _client?: DbClient,
    ): Promise<number> => updatedCount,
  );
  const deleteOwned = vi.fn(
    async (_customerId: string, _addressId: string, _client?: DbClient): Promise<number> => deletedCount,
  );
  const countOwned = vi.fn(async (_customerId: string, _client?: DbClient): Promise<number> => addressCount);
  const create = vi.fn(
    async (_data: NewDeliveryAddress, _client?: DbClient): Promise<DeliveryAddressRow> => addressRow({ id: CREATED_ID }),
  );
  const findAllOwned = vi.fn(async (_customerId: string): Promise<DeliveryAddressWithCityRow[]> => owned);
  const isActive = vi.fn(async (_cityId: string): Promise<boolean> => cityActive);
  const service = new DeliveryAddressesService(
    db as unknown as TransactionRunner,
    {
      findOwned,
      findAllOwned,
      countOwned,
      create,
      lockCustomer,
      clearDefault,
      updateOwned,
      deleteOwned,
    } as unknown as DeliveryAddressesRepository,
    { findByUserId } as unknown as CustomersRepository,
    { isActive } as unknown as CitiesService,
  );
  return {
    service,
    tx,
    db,
    findByUserId,
    findOwned,
    lockCustomer,
    clearDefault,
    updateOwned,
    deleteOwned,
    isActive,
    countOwned,
    create,
    findAllOwned,
  };
};

describe("DeliveryAddressesService", () => {
  describe("list", () => {
    it("returns the caller's addresses, mapped, in the repository's order", async () => {
      const { service, findAllOwned } = setup({
        owned: [addressRow({ isDefault: true }), addressRow({ id: CREATED_ID, label: "Work" })],
      });

      const addresses = await service.list(USER_ID);

      expect(findAllOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID);
      expect(addresses.map(({ id, label, isDefault }) => ({ id, label, isDefault }))).toStrictEqual([
        { id: ADDRESS_ID, label: "Home", isDefault: true },
        { id: CREATED_ID, label: "Work", isDefault: false },
      ]);
      expect(addresses[0]?.latitude).toBe(30.0444);
      expect(addresses[0]).not.toHaveProperty("customerId");
    });

    it("returns an empty list when the caller has no addresses", async () => {
      const { service } = setup({ owned: [] });

      expect(await service.list(USER_ID)).toStrictEqual([]);
    });

    it("throws CustomerNotFoundError and never reads addresses when the caller has no customer profile", async () => {
      const { service, findAllOwned } = setup({ customer: null });

      await expect(service.list(USER_ID)).rejects.toThrow(CustomerNotFoundError);
      expect(findAllOwned).not.toHaveBeenCalled();
    });
  });

  describe("createOne", () => {
    it("saves the address for the caller and returns it re-read with its city", async () => {
      const { service, tx, db, create, findOwned, isActive, clearDefault } = setup({
        updated: addressRow({ id: CREATED_ID, label: "Work" }),
      });
      const input = createInput();

      const address = await service.createOne(USER_ID, input);

      expect(isActive).toHaveBeenCalledExactlyOnceWith(NEW_CITY_ID);
      expect(db.transaction).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledExactlyOnceWith({ ...input, customerId: CUSTOMER_ID, isDefault: false }, tx);
      expect(clearDefault).not.toHaveBeenCalled();
      expect(findOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, CREATED_ID, tx);
      expect(address).toMatchObject({ id: CREATED_ID, label: "Work", city: { name: "Cairo" } });
    });

    it("makes the address the default when the caller has none, even with isDefault false", async () => {
      const { service, tx, create } = setup({ addressCount: 0 });

      await service.createOne(USER_ID, createInput({ isDefault: false }));

      expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isDefault: true }), tx);
    });

    it("locks, counts, clears the old default, then saves a new default, all on the transaction", async () => {
      const { service, tx, lockCustomer, countOwned, clearDefault, create } = setup();

      await service.createOne(USER_ID, createInput({ isDefault: true }));

      expect(lockCustomer).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(countOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(clearDefault).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isDefault: true }), tx);
      const order = [lockCustomer, countOwned, clearDefault, create].map((fake) => fake.mock.invocationCallOrder[0] ?? 0);
      expect(order).toStrictEqual(order.toSorted((a, b) => a - b));
    });

    it("locks the customer even when the address is not the default", async () => {
      const { service, tx, lockCustomer } = setup();

      await service.createOne(USER_ID, createInput({ isDefault: false }));

      expect(lockCustomer).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
    });

    it("saves a fifth address", async () => {
      const { service, create } = setup({ addressCount: 4 });

      await service.createOne(USER_ID, createInput());

      expect(create).toHaveBeenCalledOnce();
    });

    it("throws DeliveryAddressLimitError and writes nothing when the caller already has five", async () => {
      const { service, clearDefault, create } = setup({ addressCount: 5 });

      await expect(service.createOne(USER_ID, createInput({ isDefault: true }))).rejects.toThrow(
        DeliveryAddressLimitError,
      );
      expect(clearDefault).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it("throws DeliveryCityNotAvailableError and writes nothing when the city is unknown or inactive", async () => {
      const { service, db, create } = setup({ cityActive: false });

      await expect(service.createOne(USER_ID, createInput())).rejects.toThrow(DeliveryCityNotAvailableError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it("throws CustomerNotFoundError and writes nothing when the caller has no customer profile", async () => {
      const { service, db, isActive } = setup({ customer: null });

      await expect(service.createOne(USER_ID, createInput())).rejects.toThrow(CustomerNotFoundError);
      expect(isActive).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("getOne", () => {
    it("returns the caller's address, mapped", async () => {
      const { service, findByUserId, findOwned } = setup();

      const address = await service.getOne(USER_ID, ADDRESS_ID);

      expect(findByUserId).toHaveBeenCalledExactlyOnceWith(USER_ID);
      expect(findOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID);
      expect(address).toStrictEqual({
        id: ADDRESS_ID,
        label: "Home",
        recipientName: "John Doe",
        phoneNumber: "+201234567890",
        streetAddress: "12 Nile Corniche St, Apt 5",
        city: { id: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21", name: "Cairo", country: "Egypt" },
        state: "Cairo Governorate",
        postalCode: "11511",
        latitude: 30.0444,
        longitude: 31.2357,
        isDefault: false,
        createdAt: "2024-01-15T10:30:00.000Z",
        updatedAt: null,
      });
    });

    it("throws DeliveryAddressNotFoundError when the address is missing or another customer's", async () => {
      const { service } = setup({ found: null });

      await expect(service.getOne(USER_ID, ADDRESS_ID)).rejects.toThrow(DeliveryAddressNotFoundError);
    });

    it("throws CustomerNotFoundError and never reads an address when the caller has no customer profile", async () => {
      const { service, findOwned } = setup({ customer: null });

      await expect(service.getOne(USER_ID, ADDRESS_ID)).rejects.toThrow(CustomerNotFoundError);
      expect(findOwned).not.toHaveBeenCalled();
    });
  });

  describe("updateOne", () => {
    it("writes only the sent fields in the transaction and returns the re-read address", async () => {
      const changed = addressRow({ label: "Office", updatedAt: "2024-02-05 12:15:00" as DeliveryAddressWithCityRow["updatedAt"] });
      const { service, tx, db, updateOwned, findOwned, lockCustomer, clearDefault, isActive } = setup({
        updated: changed,
      });

      const address = await service.updateOne(USER_ID, ADDRESS_ID, { label: "Office", latitude: 30.05 });

      expect(db.transaction).toHaveBeenCalledOnce();
      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(
        CUSTOMER_ID,
        ADDRESS_ID,
        { label: "Office", latitude: 30.05 },
        tx,
      );
      expect(findOwned).toHaveBeenLastCalledWith(CUSTOMER_ID, ADDRESS_ID, tx);
      expect(lockCustomer).not.toHaveBeenCalled();
      expect(clearDefault).not.toHaveBeenCalled();
      expect(isActive).not.toHaveBeenCalled();
      expect(address.label).toBe("Office");
      expect(address.updatedAt).toBe("2024-02-05T12:15:00.000Z");
    });

    it("locks the customer and clears the old default before setting isDefault true, all on the transaction", async () => {
      const { service, tx, lockCustomer, clearDefault, updateOwned } = setup();

      await service.updateOne(USER_ID, ADDRESS_ID, { isDefault: true });

      expect(lockCustomer).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(clearDefault).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, tx);
      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID, { isDefault: true }, tx);
      expect(lockCustomer.mock.invocationCallOrder[0]).toBeLessThan(clearDefault.mock.invocationCallOrder[0] ?? 0);
      expect(clearDefault.mock.invocationCallOrder[0]).toBeLessThan(updateOwned.mock.invocationCallOrder[0] ?? 0);
    });

    it("unsets the default with isDefault false and promotes nothing", async () => {
      const { service, tx, lockCustomer, clearDefault, updateOwned } = setup({ found: addressRow({ isDefault: true }) });

      await service.updateOne(USER_ID, ADDRESS_ID, { isDefault: false });

      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID, { isDefault: false }, tx);
      expect(lockCustomer).not.toHaveBeenCalled();
      expect(clearDefault).not.toHaveBeenCalled();
    });

    it("never passes a field that is present but undefined to the repository", async () => {
      const { service, tx, updateOwned } = setup();

      await service.updateOne(USER_ID, ADDRESS_ID, { label: "Office", state: undefined, latitude: undefined });

      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID, { label: "Office" }, tx);
      expect(Object.keys(updateOwned.mock.calls[0]?.[2] ?? {})).toStrictEqual(["label"]);
    });

    it("passes null through to clear state and postalCode", async () => {
      const { service, tx, updateOwned } = setup();

      await service.updateOne(USER_ID, ADDRESS_ID, { state: null, postalCode: null });

      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(
        CUSTOMER_ID,
        ADDRESS_ID,
        { state: null, postalCode: null },
        tx,
      );
    });

    it("accepts a new active city", async () => {
      const { service, isActive, updateOwned, tx } = setup();

      await service.updateOne(USER_ID, ADDRESS_ID, { cityId: NEW_CITY_ID });

      expect(isActive).toHaveBeenCalledExactlyOnceWith(NEW_CITY_ID);
      expect(updateOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID, { cityId: NEW_CITY_ID }, tx);
    });

    it("throws DeliveryCityNotAvailableError and writes nothing when the city is unknown or inactive", async () => {
      const { service, db, updateOwned } = setup({ cityActive: false });

      await expect(service.updateOne(USER_ID, ADDRESS_ID, { cityId: NEW_CITY_ID })).rejects.toThrow(
        DeliveryCityNotAvailableError,
      );
      expect(db.transaction).not.toHaveBeenCalled();
      expect(updateOwned).not.toHaveBeenCalled();
    });

    it("throws DeliveryAddressNotFoundError and writes nothing when the address is missing or another customer's", async () => {
      const { service, db, isActive, clearDefault, updateOwned } = setup({ found: null });

      await expect(
        service.updateOne(USER_ID, ADDRESS_ID, { cityId: NEW_CITY_ID, isDefault: true }),
      ).rejects.toThrow(DeliveryAddressNotFoundError);
      expect(isActive).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
      expect(clearDefault).not.toHaveBeenCalled();
      expect(updateOwned).not.toHaveBeenCalled();
    });

    it("throws DeliveryAddressNotFoundError inside the transaction when the address is deleted before the update", async () => {
      const { service, findOwned } = setup({ updatedCount: 0 });

      await expect(service.updateOne(USER_ID, ADDRESS_ID, { isDefault: true })).rejects.toThrow(
        DeliveryAddressNotFoundError,
      );
      expect(findOwned).toHaveBeenCalledOnce();
    });

    it("throws CustomerNotFoundError and never reads an address when the caller has no customer profile", async () => {
      const { service, findOwned, db } = setup({ customer: null });

      await expect(service.updateOne(USER_ID, ADDRESS_ID, { label: "Office" })).rejects.toThrow(
        CustomerNotFoundError,
      );
      expect(findOwned).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("deleteOne", () => {
    it("deletes the caller's address by its id and the caller's customer id", async () => {
      const { service, deleteOwned } = setup();

      await service.deleteOne(USER_ID, ADDRESS_ID);

      expect(deleteOwned).toHaveBeenCalledExactlyOnceWith(CUSTOMER_ID, ADDRESS_ID);
    });

    it("throws DeliveryAddressNotFoundError when nothing was deleted", async () => {
      const { service } = setup({ deletedCount: 0 });

      await expect(service.deleteOne(USER_ID, ADDRESS_ID)).rejects.toThrow(DeliveryAddressNotFoundError);
    });

    it("throws CustomerNotFoundError and deletes nothing when the caller has no customer profile", async () => {
      const { service, deleteOwned } = setup({ customer: null });

      await expect(service.deleteOne(USER_ID, ADDRESS_ID)).rejects.toThrow(CustomerNotFoundError);
      expect(deleteOwned).not.toHaveBeenCalled();
    });
  });
});
