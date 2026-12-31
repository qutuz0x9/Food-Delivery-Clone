import type { DbClient, TransactionRunner } from "../../prisma/db.js";
import type { AuditActor, AuditService } from "../audit/index.js";
import type { AccountsService, UserContactChanges } from "../auth/index.js";
import type { CitiesService } from "../cities/index.js";
import {
  DriverBusyError,
  DriverNotFoundError,
  DriverStatusUnchangedError,
  WorkingCityNotAvailableError,
} from "./drivers.errors.js";
import { toAdminDriverSummary, toDriverProfileResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import {
  DRIVER_AUDIT,
  DRIVER_AVAILABILITY_STATUSES,
  DRIVER_STATUSES,
  type AdminDriverSummary,
  type DriverAvailabilityStatus,
  type DriverProfileChanges,
  type DriverProfileResponse,
  type DriverStatus,
  type DriverStatusChange,
  type DriverUser,
  type NewDriverProfile,
} from "./drivers.types.js";
import type { UpdateDriverProfileInput, UpdateDriverStatusInput } from "./drivers.validation.js";

const emailChanges = (email: string | undefined, currentEmail: string): UserContactChanges =>
  email === undefined || email.toLowerCase() === currentEmail.toLowerCase()
    ? {}
    : { email, normalizedEmail: email.toLowerCase(), emailVerifiedAt: null };

const phoneChanges = (phoneNumber: string | undefined, currentPhoneNumber: string): UserContactChanges =>
  phoneNumber === undefined || phoneNumber === currentPhoneNumber ? {} : { phoneNumber, phoneVerifiedAt: null };

const toContactChanges = (input: UpdateDriverProfileInput, current: DriverUser): UserContactChanges => ({
  ...emailChanges(input.email, current.email),
  ...phoneChanges(input.phoneNumber, current.phoneNumber),
});

const toProfileChanges = (input: UpdateDriverProfileInput, cityChanged: boolean): DriverProfileChanges => ({
  ...(input.firstName === undefined ? {} : { firstName: input.firstName }),
  ...(input.lastName === undefined ? {} : { lastName: input.lastName }),
  ...(input.dateOfBirth === undefined ? {} : { dateOfBirth: input.dateOfBirth }),
  ...(input.licenseNumber === undefined ? {} : { licenseNumber: input.licenseNumber }),
  ...(input.licenseExpiryDate === undefined ? {} : { licenseExpiryDate: input.licenseExpiryDate }),
  ...(cityChanged && input.workingCityId !== undefined ? { workingCityId: input.workingCityId } : {}),
});

// A busy driver stays busy: they still carry an order and can finish it.
const mustGoOffline = (status: DriverStatus, availabilityStatus: DriverAvailabilityStatus): boolean =>
  status === DRIVER_STATUSES.inactive &&
  availabilityStatus !== DRIVER_AVAILABILITY_STATUSES.busy &&
  availabilityStatus !== DRIVER_AVAILABILITY_STATUSES.offline;

const hasChanges = (changes: object): boolean => Object.keys(changes).length > 0;

export class DriversService {
  private readonly db: TransactionRunner;
  private readonly driversRepository: DriversRepository;
  private readonly citiesService: CitiesService;
  private readonly accountsService: AccountsService;
  private readonly auditService: AuditService;

  constructor(
    db: TransactionRunner,
    driversRepository: DriversRepository,
    citiesService: CitiesService,
    accountsService: AccountsService,
    auditService: AuditService,
  ) {
    this.db = db;
    this.driversRepository = driversRepository;
    this.citiesService = citiesService;
    this.accountsService = accountsService;
    this.auditService = auditService;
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

  async getProfile(userId: string): Promise<DriverProfileResponse> {
    const profile = await this.findProfileByUserId(userId);
    if (!profile) throw new DriverNotFoundError();
    return profile;
  }

  async updateProfile(userId: string, input: UpdateDriverProfileInput): Promise<DriverProfileResponse> {
    const current = await this.driversRepository.findByUserId(userId);
    if (!current?.user) throw new DriverNotFoundError();

    if (input.email !== undefined || input.phoneNumber !== undefined) {
      await this.accountsService.verifyPassword(userId, input.currentPassword ?? "");
    }

    const cityChanged = input.workingCityId !== undefined && input.workingCityId !== current.workingCityId;
    if (cityChanged) {
      if (current.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.busy) throw new DriverBusyError();
      await this.assertWorkingCityAvailable(input.workingCityId ?? "");
    }

    const contactChanges = toContactChanges(input, current.user);
    const profileChanges = toProfileChanges(input, cityChanged);

    return this.db.transaction(async (tx) => {
      if (hasChanges(contactChanges)) await this.accountsService.updateContact(userId, contactChanges, tx);
      if (hasChanges(profileChanges)) await this.driversRepository.updateProfile(userId, profileChanges, tx);
      const updated = await this.findProfileByUserId(userId, tx);
      if (!updated) throw new DriverNotFoundError();
      return updated;
    });
  }

  async setStatus(driverId: string, status: UpdateDriverStatusInput["status"], actor: AuditActor): Promise<AdminDriverSummary> {
    return this.db.transaction(async (tx) => {
      await this.driversRepository.lockById(driverId, tx);
      const current = await this.driversRepository.findSummaryForAdmin(driverId, tx);
      if (!current) throw new DriverNotFoundError();
      if (current.status === status) throw new DriverStatusUnchangedError();

      const goesOffline = mustGoOffline(status, current.availabilityStatus);
      const oldValue: DriverStatusChange = {
        status: current.status,
        ...(goesOffline ? { availabilityStatus: current.availabilityStatus } : {}),
      };
      const newValue: DriverStatusChange = {
        status,
        ...(goesOffline ? { availabilityStatus: DRIVER_AVAILABILITY_STATUSES.offline } : {}),
      };

      await this.driversRepository.setStatus(driverId, newValue, tx);
      await this.auditService.record(
        actor,
        {
          action: DRIVER_AUDIT.setStatus,
          entityName: DRIVER_AUDIT.entityName,
          entityId: driverId,
          oldValue: { ...oldValue },
          newValue: { ...newValue },
        },
        tx,
      );

      const updated = await this.driversRepository.findSummaryForAdmin(driverId, tx);
      if (!updated?.user || !updated.workingCity) throw new DriverNotFoundError();
      return toAdminDriverSummary(updated, updated.user, updated.workingCity);
    });
  }
}
