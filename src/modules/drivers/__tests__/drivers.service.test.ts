import { describe, expect, it, vi } from "vitest";
import type { Tx } from "../../../prisma/db.js";
import type { CitiesService } from "../../cities/index.js";
import { WorkingCityNotAvailableError } from "../drivers.errors.js";
import type { DriversRepository, NewDriver } from "../drivers.repository.js";
import { DriversService } from "../drivers.service.js";
import type {
  DriverRow,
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
  const driversRepository = {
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
  };
  const citiesService = { isActive: vi.fn(async (_cityId: string): Promise<boolean> => true) };
  const service = new DriversService(
    driversRepository as unknown as DriversRepository,
    citiesService as unknown as CitiesService,
  );
  return { service, tx, driversRepository, citiesService };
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
});
