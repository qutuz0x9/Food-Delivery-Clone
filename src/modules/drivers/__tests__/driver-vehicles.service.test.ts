import { describe, expect, it, vi } from "vitest";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import { DriverVehiclesService } from "../driver-vehicles.service.js";
import { DriverBusyError, DriverNotFoundError, DriverVehicleNotFoundError } from "../drivers.errors.js";
import type { DriversRepository } from "../drivers.repository.js";
import type { DriverVehicleRow, DriverWithRelationsRow, NewVehicle } from "../drivers.types.js";
import type { UpdateVehicleInput } from "../drivers.validation.js";

const USER_ID = "user-1";
const DRIVER_ID = "driver-1";

const vehicleRow = (overrides: Partial<DriverVehicleRow> = {}): DriverVehicleRow =>
  ({
    id: "vehicle-1",
    driverId: DRIVER_ID,
    vehicleType: "motorcycle",
    brand: "Honda",
    model: "CB125",
    color: null,
    plateNumber: "ABC 1234",
    manufactureYear: null,
    insuranceExpiryDate: null,
    isActive: true,
    createdAt: "2026-12-28 10:00:00",
    ...overrides,
  }) as unknown as DriverVehicleRow;

const car: NewVehicle = { vehicleType: "car", brand: "Toyota", model: "Yaris", plateNumber: "DEF 5678" };

interface SetupOptions {
  readonly driver?: { id: string; availabilityStatus: string } | null;
  readonly previous?: DriverVehicleRow | null;
  readonly updated?: DriverVehicleRow | null;
}

const setup = ({
  driver = { id: DRIVER_ID, availabilityStatus: "offline" },
  previous = null,
  updated = vehicleRow(),
}: SetupOptions = {}) => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };
  const calls: string[] = [];

  const findByUserId = vi.fn(async (_userId: string, _client?: DbClient) => driver as unknown as DriverWithRelationsRow);
  const lockById = vi.fn(async (_driverId: string, _tx: Tx) => void calls.push("lock"));
  const findVehicles = vi.fn(async (_driverId: string) => [vehicleRow()]);
  const findVehicleByPlate = vi.fn(async (_driverId: string, _plate: string, _client?: DbClient) => previous);
  const deactivateVehicles = vi.fn(async (_driverId: string, _client?: DbClient) => void calls.push("deactivate"));
  const createVehicle = vi.fn(async (_driverId: string, _data: NewVehicle, _client?: DbClient) => {
    calls.push("create");
    return vehicleRow({ id: "vehicle-2", vehicleType: "car" });
  });
  const reactivateVehicle = vi.fn(async (_driverId: string, id: string, _data: NewVehicle, _client?: DbClient) => {
    calls.push("reactivate");
    return vehicleRow({ id });
  });
  const updateVehicle = vi.fn(
    async (_driverId: string, _vehicleId: string, _changes: UpdateVehicleInput, _client?: DbClient) => updated,
  );

  const service = new DriverVehiclesService(
    db as unknown as TransactionRunner,
    {
      findByUserId,
      lockById,
      findVehicles,
      findVehicleByPlate,
      deactivateVehicles,
      createVehicle,
      reactivateVehicle,
      updateVehicle,
    } as unknown as DriversRepository,
  );
  return { service, tx, db, calls, findVehicleByPlate, deactivateVehicles, createVehicle, reactivateVehicle, updateVehicle };
};

describe("DriverVehiclesService", () => {
  describe("list", () => {
    it("returns the driver's vehicles with an ISO date", async () => {
      const { service } = setup();

      const vehicles = await service.list(USER_ID);

      expect(vehicles).toMatchObject([{ id: "vehicle-1", isActive: true, createdAt: "2026-12-28T10:00:00.000Z" }]);
    });

    it("throws DriverNotFoundError without a driver profile", async () => {
      const { service } = setup({ driver: null });

      await expect(service.list(USER_ID)).rejects.toThrow(DriverNotFoundError);
    });
  });

  describe("replaceActive", () => {
    it("locks the driver, turns the old vehicle off, then saves the new one", async () => {
      const { service, tx, calls, createVehicle } = setup();

      const vehicle = await service.replaceActive(USER_ID, car);

      expect(calls).toStrictEqual(["lock", "deactivate", "create"]);
      expect(createVehicle).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, car, tx);
      expect(vehicle.id).toBe("vehicle-2");
    });

    it("turns an old vehicle with the same plate on again instead of adding one", async () => {
      const { service, tx, calls, reactivateVehicle, createVehicle } = setup({
        previous: vehicleRow({ id: "old-bike", isActive: false }),
      });

      const vehicle = await service.replaceActive(USER_ID, car);

      expect(calls).toStrictEqual(["lock", "deactivate", "reactivate"]);
      expect(reactivateVehicle).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, "old-bike", car, tx);
      expect(createVehicle).not.toHaveBeenCalled();
      expect(vehicle.id).toBe("old-bike");
    });

    it("adds a new vehicle without looking up a plate when none is sent", async () => {
      const { service, findVehicleByPlate, createVehicle } = setup();

      await service.replaceActive(USER_ID, { vehicleType: "bicycle", brand: "Giant", model: "Escape" });

      expect(findVehicleByPlate).not.toHaveBeenCalled();
      expect(createVehicle).toHaveBeenCalledOnce();
    });

    it("throws DriverBusyError and writes nothing during a delivery", async () => {
      const { service, deactivateVehicles, createVehicle } = setup({
        driver: { id: DRIVER_ID, availabilityStatus: "busy" },
      });

      await expect(service.replaceActive(USER_ID, car)).rejects.toThrow(DriverBusyError);
      expect(deactivateVehicles).not.toHaveBeenCalled();
      expect(createVehicle).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    it("locks the driver and passes only the sent changes", async () => {
      const { service, tx, calls, updateVehicle } = setup();

      await service.update(USER_ID, "vehicle-1", { color: "Black" });

      expect(calls).toStrictEqual(["lock"]);
      expect(updateVehicle).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, "vehicle-1", { color: "Black" }, tx);
    });

    it("throws DriverVehicleNotFoundError when the vehicle is not the driver's", async () => {
      const { service } = setup({ updated: null });

      await expect(service.update(USER_ID, "vehicle-9", { color: "Black" })).rejects.toThrow(DriverVehicleNotFoundError);
    });

    it("throws DriverBusyError and updates nothing during a delivery", async () => {
      const { service, updateVehicle } = setup({ driver: { id: DRIVER_ID, availabilityStatus: "busy" } });

      await expect(service.update(USER_ID, "vehicle-1", { color: "Black" })).rejects.toThrow(DriverBusyError);
      expect(updateVehicle).not.toHaveBeenCalled();
    });
  });
});
