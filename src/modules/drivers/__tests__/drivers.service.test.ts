import { describe, expect, it, vi } from "vitest";
import type { TransactionRunner, Tx } from "../../../prisma/db.js";
import type { AuditActor, AuditEntry, AuditService } from "../../audit/index.js";
import { InvalidCurrentPasswordError, PhoneNumberInUseError } from "../../auth/auth.errors.js";
import type { AccountsService, UserContactChanges } from "../../auth/index.js";
import type { CitiesService } from "../../cities/index.js";
import {
  DriverBusyError,
  DriverNotFoundError,
  DriverStatusUnchangedError,
  LicenseNumberInUseError,
  WorkingCityNotAvailableError,
} from "../drivers.errors.js";
import type { DriversRepository, NewDriver } from "../drivers.repository.js";
import { DriversService } from "../drivers.service.js";
import type {
  AdminDriverRow,
  DriverProfileChanges,
  DriverRow,
  DriverStatusChange,
  DriverVehicleRow,
  DriverWithRelationsRow,
  NewDriverProfile,
  NewVehicle,
} from "../drivers.types.js";

const driverRow = {
  id: "driver-1",
  userId: "user-1",
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  profileImageUrl: null,
  nationalId: "29204180101234",
  licenseNumber: "LIC-559213",
  licenseExpiryDate: "2027-08-30",
  workingCityId: "city-1",
  status: "pending",
  availabilityStatus: "offline",
  rating: "0.00",
  totalDeliveries: 0,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: "2026-12-17 10:00:00",
} as unknown as DriverRow;

const driverWithRelations = {
  ...driverRow,
  user: { email: "omar@example.com", phoneNumber: "+201001234567" },
  workingCity: { id: "city-1", name: "Cairo", country: "Egypt" },
} as unknown as DriverWithRelationsRow;

const adminDriverRow = {
  ...driverRow,
  user: { email: "omar@example.com", phoneNumber: "+201001234567", accountStatus: "active" },
  workingCity: { id: "city-1", name: "Cairo", country: "Egypt" },
} as unknown as AdminDriverRow;

const vehicleRow = {
  id: "vehicle-1",
  driverId: "driver-1",
  vehicleType: "motorcycle",
  brand: "Honda",
  model: "CB125",
  color: null,
  plateNumber: null,
  manufactureYear: null,
  insuranceExpiryDate: null,
  isActive: true,
  createdAt: "2026-12-17 10:00:00",
} as unknown as DriverVehicleRow;

const vehicle: NewVehicle = { vehicleType: "motorcycle", brand: "Honda", model: "CB125" };

const input: NewDriverProfile = {
  userId: "user-1",
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  nationalId: "29204180101234",
  licenseNumber: "LIC-559213",
  licenseExpiryDate: "2027-08-30",
  workingCityId: "city-1",
  vehicle,
};

const setup = () => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = {
    transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)),
  };
  const driversRepository = {
    updateProfile: vi.fn(
      async (_userId: string, _changes: DriverProfileChanges, _client?: unknown): Promise<void> => undefined,
    ),
    createDriver: vi.fn(async (_data: NewDriver, _client?: unknown): Promise<DriverRow> => driverRow),
    createVehicle: vi.fn(
      async (_driverId: string, _data: NewVehicle, _client?: unknown): Promise<DriverVehicleRow> => vehicleRow,
    ),
    findByUserId: vi.fn(
      async (_userId: string, _client?: unknown): Promise<DriverWithRelationsRow | null> => driverWithRelations,
    ),
    findActiveVehicle: vi.fn(
      async (_driverId: string, _client?: unknown): Promise<DriverVehicleRow | null> => vehicleRow,
    ),
    lockById: vi.fn(async (_driverId: string, _tx: Tx): Promise<void> => undefined),
    findSummaryForAdmin: vi.fn(
      async (_driverId: string, _client?: unknown): Promise<AdminDriverRow | null> => adminDriverRow,
    ),
    setStatus: vi.fn(async (_driverId: string, _change: DriverStatusChange, _client?: unknown): Promise<void> => undefined),
  };
  const citiesService = { isActive: vi.fn(async (_cityId: string): Promise<boolean> => true) };
  const accountsService = {
    verifyPassword: vi.fn(async (_userId: string, _password: string): Promise<void> => undefined),
    updateContact: vi.fn(
      async (_userId: string, _changes: UserContactChanges, _client?: unknown): Promise<void> => undefined,
    ),
  };
  const audit = {
    record: vi.fn(async (_actor: AuditActor, _entry: AuditEntry, _tx: Tx): Promise<void> => undefined),
  };
  const service = new DriversService(
    db as unknown as TransactionRunner,
    driversRepository as unknown as DriversRepository,
    citiesService as unknown as CitiesService,
    accountsService as unknown as AccountsService,
    audit as unknown as AuditService,
  );
  return { service, tx, db, driversRepository, citiesService, accountsService, audit };
};

describe("DriversService", () => {
  describe("assertWorkingCityAvailable", () => {
    it("resolves for an active city", async () => {
      const { service, citiesService } = setup();

      await expect(service.assertWorkingCityAvailable("city-1")).resolves.toBeUndefined();
      expect(citiesService.isActive).toHaveBeenCalledExactlyOnceWith("city-1");
    });

    it("throws WorkingCityNotAvailableError for an unknown or inactive city", async () => {
      const { service, citiesService } = setup();
      citiesService.isActive.mockResolvedValue(false);

      await expect(service.assertWorkingCityAvailable("city-x")).rejects.toBeInstanceOf(WorkingCityNotAvailableError);
    });
  });

  describe("createProfile", () => {
    it("creates the driver and then the vehicle, both with the caller's transaction client", async () => {
      const { service, tx, driversRepository } = setup();

      await service.createProfile(input, tx);

      expect(driversRepository.createDriver).toHaveBeenCalledExactlyOnceWith(
        {
          userId: "user-1",
          firstName: "Omar",
          lastName: "Hassan",
          dateOfBirth: "1992-04-18",
          nationalId: "29204180101234",
          licenseNumber: "LIC-559213",
          licenseExpiryDate: "2027-08-30",
          workingCityId: "city-1",
        },
        tx,
      );
      expect(driversRepository.createVehicle).toHaveBeenCalledExactlyOnceWith("driver-1", vehicle, tx);
    });

    it("reads the new profile back inside the same transaction and returns it", async () => {
      const { service, tx, driversRepository } = setup();

      const result = await service.createProfile(input, tx);

      expect(driversRepository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", tx);
      expect(driversRepository.findActiveVehicle).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
      expect(result).toMatchObject({ id: "driver-1", status: "pending", vehicle: { id: "vehicle-1" } });
    });

    it("creates no vehicle when the driver write fails", async () => {
      const { service, tx, driversRepository } = setup();
      driversRepository.createDriver.mockRejectedValue(new Error("conflict"));

      await expect(service.createProfile(input, tx)).rejects.toThrow("conflict");
      expect(driversRepository.createVehicle).not.toHaveBeenCalled();
    });

    it("fails with a plain (500) error when the new profile can't be read back", async () => {
      const { service, tx, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue(null);

      await expect(service.createProfile(input, tx)).rejects.toThrow("could not be read back");
    });
  });

  describe("findProfileByUserId", () => {
    it("returns the profile with the user's email and phone, the city and the active vehicle", async () => {
      const { service } = setup();

      const result = await service.findProfileByUserId("user-1");

      expect(result).toMatchObject({
        email: "omar@example.com",
        phoneNumber: "+201001234567",
        workingCity: { id: "city-1", name: "Cairo", country: "Egypt" },
        vehicle: { id: "vehicle-1" },
      });
    });

    it("returns null and reads no vehicle when the user has no driver profile", async () => {
      const { service, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue(null);

      const result = await service.findProfileByUserId("user-2");

      expect(result).toBeNull();
      expect(driversRepository.findActiveVehicle).not.toHaveBeenCalled();
    });

    it("returns null when the driver's user is soft-deleted", async () => {
      const { service, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue({ ...driverWithRelations, user: null });

      expect(await service.findProfileByUserId("user-1")).toBeNull();
    });
  });

  describe("getProfile", () => {
    it("returns the driver's profile", async () => {
      const { service, driversRepository } = setup();

      const result = await service.getProfile("user-1");

      expect(driversRepository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", undefined);
      expect(result).toMatchObject({ id: "driver-1", status: "pending", email: "omar@example.com" });
    });

    it("throws DriverNotFoundError when the user has no driver profile", async () => {
      const { service, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue(null);

      await expect(service.getProfile("user-1")).rejects.toBeInstanceOf(DriverNotFoundError);
    });
  });

  describe("updateProfile", () => {
    const busyDriver = { ...driverWithRelations, availabilityStatus: "busy" } as unknown as DriverWithRelationsRow;

    it("writes the profile changes and reads the profile back, both inside one transaction", async () => {
      const { service, tx, db, driversRepository, accountsService } = setup();

      const result = await service.updateProfile("user-1", {
        firstName: "Omar",
        lastName: "Ali",
        dateOfBirth: "1990-01-01",
        licenseNumber: "LIC-NEW",
        licenseExpiryDate: "2029-01-01",
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(driversRepository.updateProfile).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        {
          firstName: "Omar",
          lastName: "Ali",
          dateOfBirth: "1990-01-01",
          licenseNumber: "LIC-NEW",
          licenseExpiryDate: "2029-01-01",
        },
        tx,
      );
      expect(driversRepository.findByUserId).toHaveBeenLastCalledWith("user-1", tx);
      expect(accountsService.verifyPassword).not.toHaveBeenCalled();
      expect(accountsService.updateContact).not.toHaveBeenCalled();
      expect(result).toMatchObject({ id: "driver-1" });
    });

    it("throws DriverNotFoundError and writes nothing when the user has no driver profile", async () => {
      const { service, driversRepository, db } = setup();
      driversRepository.findByUserId.mockResolvedValue(null);

      await expect(service.updateProfile("user-1", { firstName: "Omar" })).rejects.toBeInstanceOf(
        DriverNotFoundError,
      );
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("lets a pending driver edit the profile", async () => {
      const { service, driversRepository } = setup();

      await service.updateProfile("user-1", { lastName: "Ali" });

      expect(driversRepository.updateProfile).toHaveBeenCalledTimes(1);
    });

    it("checks the current password, then changes the phone through updateContact with the transaction client", async () => {
      const { service, tx, accountsService, driversRepository } = setup();

      await service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "secret-1" });

      expect(accountsService.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "secret-1");
      expect(accountsService.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { phoneNumber: "+201009876543", phoneVerifiedAt: null },
        tx,
      );
      expect(driversRepository.updateProfile).not.toHaveBeenCalled();
    });

    it("checks the current password, then changes the email with its normalized form and clears emailVerifiedAt", async () => {
      const { service, tx, accountsService } = setup();

      await service.updateProfile("user-1", { email: "Omar.New@Example.com", currentPassword: "secret-1" });

      expect(accountsService.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "secret-1");
      expect(accountsService.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { email: "Omar.New@Example.com", normalizedEmail: "omar.new@example.com", emailVerifiedAt: null },
        tx,
      );
    });

    it("throws InvalidCurrentPasswordError and writes nothing when the password is wrong", async () => {
      const { service, db, accountsService } = setup();
      accountsService.verifyPassword.mockRejectedValue(new InvalidCurrentPasswordError());

      await expect(
        service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "wrong" }),
      ).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(accountsService.updateContact).not.toHaveBeenCalled();
    });

    it("checks the password but changes no contact when the same phone and email (any case) are sent", async () => {
      const { service, accountsService } = setup();

      await service.updateProfile("user-1", {
        phoneNumber: "+201001234567",
        email: "OMAR@example.com",
        currentPassword: "secret-1",
      });

      expect(accountsService.verifyPassword).toHaveBeenCalledTimes(1);
      expect(accountsService.updateContact).not.toHaveBeenCalled();
    });

    it("rethrows a phone conflict from updateContact, so the transaction rolls back", async () => {
      const { service, accountsService, driversRepository } = setup();
      accountsService.updateContact.mockRejectedValue(new PhoneNumberInUseError());

      await expect(
        service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "x", firstName: "Omar" }),
      ).rejects.toBeInstanceOf(PhoneNumberInUseError);
      expect(driversRepository.updateProfile).not.toHaveBeenCalled();
    });

    it("rethrows a licence conflict from the repository", async () => {
      const { service, driversRepository } = setup();
      driversRepository.updateProfile.mockRejectedValue(new LicenseNumberInUseError());

      await expect(service.updateProfile("user-1", { licenseNumber: "LIC-TAKEN" })).rejects.toBeInstanceOf(
        LicenseNumberInUseError,
      );
    });

    it("moves the driver to a new active city", async () => {
      const { service, tx, citiesService, driversRepository } = setup();

      await service.updateProfile("user-1", { workingCityId: "city-2" });

      expect(citiesService.isActive).toHaveBeenCalledExactlyOnceWith("city-2");
      expect(driversRepository.updateProfile).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { workingCityId: "city-2" },
        tx,
      );
    });

    it("throws WorkingCityNotAvailableError and writes nothing for an unknown or inactive new city", async () => {
      const { service, citiesService, db } = setup();
      citiesService.isActive.mockResolvedValue(false);

      await expect(service.updateProfile("user-1", { workingCityId: "city-x" })).rejects.toBeInstanceOf(
        WorkingCityNotAvailableError,
      );
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("throws DriverBusyError and writes nothing when a busy driver changes city", async () => {
      const { service, driversRepository, db } = setup();
      driversRepository.findByUserId.mockResolvedValue(busyDriver);

      await expect(service.updateProfile("user-1", { workingCityId: "city-2" })).rejects.toBeInstanceOf(
        DriverBusyError,
      );
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("lets a busy driver change other fields", async () => {
      const { service, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue(busyDriver);

      await service.updateProfile("user-1", { firstName: "Omar" });

      expect(driversRepository.updateProfile).toHaveBeenCalledTimes(1);
    });

    it("skips the active-city check and writes no city when the current city is sent", async () => {
      const { service, citiesService, driversRepository } = setup();

      await service.updateProfile("user-1", { workingCityId: "city-1", firstName: "Omar" });

      expect(citiesService.isActive).not.toHaveBeenCalled();
      expect(driversRepository.updateProfile.mock.calls[0]?.[1]).toStrictEqual({ firstName: "Omar" });
    });

    it("lets a busy driver send the current city with other changes", async () => {
      const { service, citiesService, driversRepository } = setup();
      driversRepository.findByUserId.mockResolvedValue(busyDriver);

      await service.updateProfile("user-1", { workingCityId: "city-1", firstName: "Omar" });

      expect(citiesService.isActive).not.toHaveBeenCalled();
      expect(driversRepository.updateProfile.mock.calls[0]?.[1]).toStrictEqual({ firstName: "Omar" });
    });
  });

  describe("setStatus", () => {
    const actor: AuditActor = { userId: "admin-1", ipAddress: "203.0.113.7", userAgent: "unknown", requestId: "req-1" };

    it("locks the driver, changes the status, audits old → new, all in one transaction, and returns the summary", async () => {
      const { service, tx, db, driversRepository, audit } = setup();
      driversRepository.findSummaryForAdmin
        .mockResolvedValueOnce(adminDriverRow)
        .mockResolvedValueOnce({ ...adminDriverRow, status: "active" } as AdminDriverRow);

      const result = await service.setStatus("driver-1", "active", actor);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(driversRepository.lockById).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
      expect(driversRepository.setStatus).toHaveBeenCalledExactlyOnceWith("driver-1", { status: "active" }, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
          action: "driver.status.update",
          entityName: "drivers",
          entityId: "driver-1",
          oldValue: { status: "pending" },
          newValue: { status: "active" },
        },
        tx,
      );
      expect(driversRepository.findSummaryForAdmin).toHaveBeenNthCalledWith(1, "driver-1", tx);
      expect(driversRepository.findSummaryForAdmin).toHaveBeenNthCalledWith(2, "driver-1", tx);
      expect(result).toMatchObject({ id: "driver-1", status: "active", accountStatus: "active" });
    });

    it("locks the row before it reads the current status", async () => {
      const { service, driversRepository } = setup();

      await service.setStatus("driver-1", "inactive", actor);

      expect(driversRepository.lockById.mock.invocationCallOrder[0]).toBeLessThan(
        driversRepository.findSummaryForAdmin.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it.each(["available", "on_break"] as const)("sends a driver who is %s offline and audits both values", async (availabilityStatus) => {
      const { service, tx, driversRepository, audit } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue({ ...adminDriverRow, status: "active", availabilityStatus } as AdminDriverRow);

      await service.setStatus("driver-1", "inactive", actor);

      const change = { status: "inactive", availabilityStatus: "offline" };
      expect(driversRepository.setStatus).toHaveBeenCalledExactlyOnceWith("driver-1", change, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        expect.objectContaining({ oldValue: { status: "active", availabilityStatus }, newValue: change }),
        tx,
      );
    });

    it("keeps a busy driver busy", async () => {
      const { service, tx, driversRepository } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue({ ...adminDriverRow, status: "active", availabilityStatus: "busy" } as AdminDriverRow);

      await service.setStatus("driver-1", "inactive", actor);

      expect(driversRepository.setStatus).toHaveBeenCalledExactlyOnceWith("driver-1", { status: "inactive" }, tx);
    });

    it("leaves the availability alone when it activates a driver", async () => {
      const { service, tx, driversRepository } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue({ ...adminDriverRow, status: "inactive", availabilityStatus: "on_break" } as AdminDriverRow);

      await service.setStatus("driver-1", "active", actor);

      expect(driversRepository.setStatus).toHaveBeenCalledExactlyOnceWith("driver-1", { status: "active" }, tx);
    });

    it("records the status it replaced, not pending, when the driver was active", async () => {
      const { service, driversRepository, audit } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue({ ...adminDriverRow, status: "active" } as AdminDriverRow);

      await service.setStatus("driver-1", "inactive", actor);

      expect(audit.record.mock.calls[0]?.[1]).toMatchObject({
        oldValue: { status: "active" },
        newValue: { status: "inactive" },
      });
    });

    it("throws DriverNotFoundError and writes nothing for an unknown or deleted driver", async () => {
      const { service, driversRepository, audit } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue(null);

      await expect(service.setStatus("driver-9", "active", actor)).rejects.toBeInstanceOf(DriverNotFoundError);
      expect(driversRepository.setStatus).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("throws DriverStatusUnchangedError and writes nothing when the driver already has the status", async () => {
      const { service, driversRepository, audit } = setup();
      driversRepository.findSummaryForAdmin.mockResolvedValue({ ...adminDriverRow, status: "inactive" } as AdminDriverRow);

      await expect(service.setStatus("driver-1", "inactive", actor)).rejects.toBeInstanceOf(DriverStatusUnchangedError);
      expect(driversRepository.setStatus).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
