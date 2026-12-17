import type { DbClient } from "../../prisma/db.js";
import type { CitiesService } from "../cities/index.js";
import { WorkingCityNotAvailableError } from "./drivers.errors.js";
import { toDriverProfileResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import type { DriverProfileResponse, NewDriverProfile } from "./drivers.types.js";

export class DriversService {
  private readonly driversRepository: DriversRepository;
  private readonly citiesService: CitiesService;

  constructor(driversRepository: DriversRepository, citiesService: CitiesService) {
    this.driversRepository = driversRepository;
    this.citiesService = citiesService;
  }

  async assertWorkingCityAvailable(cityId: string): Promise<void> {
    if (!(await this.citiesService.isActive(cityId))) throw new WorkingCityNotAvailableError();
  }

  async createProfile(input: NewDriverProfile, client: DbClient): Promise<DriverProfileResponse> {
    const { vehicle, ...driverData } = input;
    const driver = await this.driversRepository.createDriver(driverData, client);
    await this.driversRepository.createVehicle(driver.id, vehicle, client);
    const profile = await this.findProfileByUserId(driver.userId, client);
    if (!profile) throw new Error(`Driver ${driver.id} was created but could not be read back`);
    return profile;
  }

  async findProfileByUserId(userId: string, client?: DbClient): Promise<DriverProfileResponse | null> {
    const driver = await this.driversRepository.findByUserId(userId, client);
    if (!driver?.user || !driver.workingCity) return null;
    const vehicle = await this.driversRepository.findActiveVehicle(driver.id, client);
    return toDriverProfileResponse(driver, driver.user, driver.workingCity, vehicle);
  }
}
