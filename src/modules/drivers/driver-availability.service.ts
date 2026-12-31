import type { DriverLocationsRepository } from "./driver-locations.repository.js";
import { DriverBusyError, DriverNotActiveError, DriverNotFoundError, DriverOfflineError } from "./drivers.errors.js";
import { toDriverAvailabilityResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import {
  DRIVER_AVAILABILITY_STATUSES,
  DRIVER_STATUSES,
  type DriverAvailabilityResponse,
  type DriverAvailabilityRow,
} from "./drivers.types.js";
import type { RecordLocationInput, UpdateAvailabilityInput } from "./drivers.validation.js";

const BUSY_MESSAGE = "Availability can't change while a delivery is in progress";

export class DriverAvailabilityService {
  private readonly driversRepository: DriversRepository;
  private readonly locationsRepository: DriverLocationsRepository;

  constructor(driversRepository: DriversRepository, locationsRepository: DriverLocationsRepository) {
    this.driversRepository = driversRepository;
    this.locationsRepository = locationsRepository;
  }

  async getAvailability(userId: string): Promise<DriverAvailabilityResponse> {
    return toDriverAvailabilityResponse(await this.requireAvailability(userId));
  }

  async setAvailability(
    userId: string,
    { availabilityStatus }: UpdateAvailabilityInput,
  ): Promise<DriverAvailabilityResponse> {
    const changed = await this.driversRepository.setAvailabilityIfAllowed(userId, availabilityStatus);
    const driver = await this.requireAvailability(userId);
    if (changed) return toDriverAvailabilityResponse(driver);
    if (driver.status !== DRIVER_STATUSES.active) throw new DriverNotActiveError();
    throw new DriverBusyError(BUSY_MESSAGE);
  }

  async recordLocation(userId: string, input: RecordLocationInput): Promise<string> {
    const driver = await this.requireAvailability(userId);
    const isDelivering = driver.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.busy;
    if (driver.status !== DRIVER_STATUSES.active && !isDelivering) throw new DriverNotActiveError();
    if (driver.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.offline) throw new DriverOfflineError();

    const recordedAt = input.recordedAt ?? new Date().toISOString();
    await this.locationsRepository.create(driver.id, { ...input, recordedAt });
    return recordedAt;
  }

  private async requireAvailability(userId: string): Promise<DriverAvailabilityRow> {
    const driver = await this.driversRepository.findAvailability(userId);
    if (!driver) throw new DriverNotFoundError();
    return driver;
  }
}
