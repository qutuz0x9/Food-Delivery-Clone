import type { TransactionRunner, Tx } from "../../prisma/db.js";
import { DriverBusyError, DriverNotFoundError, DriverVehicleNotFoundError } from "./drivers.errors.js";
import { toDriverVehicleResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import { DRIVER_AVAILABILITY_STATUSES, type DriverVehicleResponse } from "./drivers.types.js";
import type { CreateVehicleInput, UpdateVehicleInput } from "./drivers.validation.js";

const BUSY_MESSAGE = "Vehicles can't change while a delivery is in progress";

export class DriverVehiclesService {
  private readonly db: TransactionRunner;
  private readonly driversRepository: DriversRepository;

  constructor(db: TransactionRunner, driversRepository: DriversRepository) {
    this.db = db;
    this.driversRepository = driversRepository;
  }

  async list(userId: string): Promise<DriverVehicleResponse[]> {
    const driverId = await this.requireDriverId(userId);
    const vehicles = await this.driversRepository.findVehicles(driverId);
    return vehicles.map(toDriverVehicleResponse);
  }

  async replaceActive(userId: string, input: CreateVehicleInput): Promise<DriverVehicleResponse> {
    const driverId = await this.requireDriverId(userId);

    const vehicle = await this.db.transaction(async (tx) => {
      await this.lockFreeDriver(userId, driverId, tx);
      // A plate stays taken by its history row, so going back to an old vehicle turns that row on again.
      const previous = input.plateNumber
        ? await this.driversRepository.findVehicleByPlate(driverId, input.plateNumber, tx)
        : null;
      await this.driversRepository.deactivateVehicles(driverId, tx);
      if (!previous) return this.driversRepository.createVehicle(driverId, input, tx);

      const reactivated = await this.driversRepository.reactivateVehicle(driverId, previous.id, input, tx);
      if (!reactivated) throw new DriverVehicleNotFoundError();
      return reactivated;
    });

    return toDriverVehicleResponse(vehicle);
  }

  async update(userId: string, vehicleId: string, changes: UpdateVehicleInput): Promise<DriverVehicleResponse> {
    const driverId = await this.requireDriverId(userId);

    const vehicle = await this.db.transaction(async (tx) => {
      await this.lockFreeDriver(userId, driverId, tx);
      const updated = await this.driversRepository.updateVehicle(driverId, vehicleId, changes, tx);
      if (!updated) throw new DriverVehicleNotFoundError();
      return updated;
    });

    return toDriverVehicleResponse(vehicle);
  }

  // Lock first, then read: availability and the active vehicle must not change under this write.
  private async lockFreeDriver(userId: string, driverId: string, tx: Tx): Promise<void> {
    await this.driversRepository.lockById(driverId, tx);
    const driver = await this.driversRepository.findByUserId(userId, tx);
    if (!driver) throw new DriverNotFoundError();
    if (driver.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.busy) throw new DriverBusyError(BUSY_MESSAGE);
  }

  private async requireDriverId(userId: string): Promise<string> {
    const driver = await this.driversRepository.findByUserId(userId);
    if (!driver) throw new DriverNotFoundError();
    return driver.id;
  }
}
