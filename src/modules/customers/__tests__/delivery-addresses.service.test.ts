import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { CitiesService } from "../../cities/index.js";
import {
  CustomerNotFoundError,
  DeliveryAddressNotFoundError,
  DeliveryCityNotAvailableError,
} from "../customers.errors.js";
import type { CustomerRow, CustomersRepository } from "../customers.repository.js";
import type {
  DeliveryAddressChanges,
  DeliveryAddressesRepository,
  DeliveryAddressWithCityRow,
} from "../delivery-addresses.repository.js";
import { DeliveryAddressesService } from "../delivery-addresses.service.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const CUSTOMER_ID = "7d8c5e9a-8b2f-4c1a-9d72-123456789abc";
const ADDRESS_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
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

interface SetupOptions {
  readonly customer?: CustomerRow | null;
  readonly found?: DeliveryAddressWithCityRow | null;
  readonly updated?: DeliveryAddressWithCityRow | null;
  readonly updatedCount?: number;
  readonly deletedCount?: number;
  readonly cityActive?: boolean;
}

const setup = ({
  customer = { id: CUSTOMER_ID, userId: USER_ID } as CustomerRow,
  found = addressRow(),
  updated = found,
  updatedCount = 1,
  deletedCount = 1,
  cityActive = true,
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
  const isActive = vi.fn(async (_cityId: string): Promise<boolean> => cityActive);
  const service = new DeliveryAddressesService(
    db as unknown as TransactionRunner,
    { findOwned, lockCustomer, clearDefault, updateOwned, deleteOwned } as unknown as DeliveryAddressesRepository,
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
  };
};

describe("DeliveryAddressesService", () => {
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
