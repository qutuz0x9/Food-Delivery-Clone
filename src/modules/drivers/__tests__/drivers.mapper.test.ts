import { describe, expect, it } from "vitest";
import { toAdminDriverSummary, toDriverProfileResponse } from "../drivers.mapper.js";
import type { DriverAdminUser, DriverCity, DriverRow, DriverUser, DriverVehicleRow } from "../drivers.types.js";

const driver = {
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
  rating: "4.75",
  totalDeliveries: 12,
  createdAt: "2026-12-17 10:00:00.123",
  updatedAt: "2026-12-17 11:30:00",
} as unknown as DriverRow;

const user: DriverUser = { email: "omar@example.com", phoneNumber: "+201001234567" };

const city = { id: "city-1", name: "Cairo", country: "Egypt", isActive: true } as unknown as DriverCity;

const vehicle = {
  id: "vehicle-1",
  driverId: "driver-1",
  vehicleType: "motorcycle",
  brand: "Honda",
  model: "CB125",
  color: null,
  plateNumber: "ABC 1234",
  manufactureYear: 2021,
  insuranceExpiryDate: null,
  isActive: true,
  createdAt: "2026-12-17 10:00:00",
} as unknown as DriverVehicleRow;

describe("toDriverProfileResponse", () => {
  it("lists every field by name, reads timestamps as UTC and the rating as a number", () => {
    expect(toDriverProfileResponse(driver, user, city, vehicle)).toStrictEqual({
      id: "driver-1",
      firstName: "Omar",
      lastName: "Hassan",
      email: "omar@example.com",
      phoneNumber: "+201001234567",
      dateOfBirth: "1992-04-18",
      profileImageUrl: null,
      nationalId: "29204180101234",
      licenseNumber: "LIC-559213",
      licenseExpiryDate: "2027-08-30",
      workingCity: { id: "city-1", name: "Cairo", country: "Egypt" },
      status: "pending",
      availabilityStatus: "offline",
      rating: 4.75,
      totalDeliveries: 12,
      vehicle: {
        id: "vehicle-1",
        vehicleType: "motorcycle",
        brand: "Honda",
        model: "CB125",
        color: null,
        plateNumber: "ABC 1234",
        manufactureYear: 2021,
        insuranceExpiryDate: null,
        isActive: true,
        createdAt: "2026-12-17T10:00:00.000Z",
      },
      createdAt: "2026-12-17T10:00:00.123Z",
      updatedAt: "2026-12-17T11:30:00.000Z",
    });
  });

  it("answers vehicle null when the driver has no active vehicle", () => {
    expect(toDriverProfileResponse(driver, user, city, null).vehicle).toBeNull();
  });

  it("answers 0 for a missing rating or delivery count", () => {
    const fresh = { ...driver, rating: null, totalDeliveries: null } as unknown as DriverRow;

    const result = toDriverProfileResponse(fresh, user, city, null);

    expect(result.rating).toBe(0);
    expect(result.totalDeliveries).toBe(0);
  });
});

describe("toAdminDriverSummary", () => {
  const adminUser: DriverAdminUser = { email: "omar@example.com", phoneNumber: "+201001234567", accountStatus: "suspended" };

  it("lists every summary field by name, with the account status and the rating as a number", () => {
    expect(toAdminDriverSummary(driver, adminUser, city)).toStrictEqual({
      id: "driver-1",
      userId: "user-1",
      firstName: "Omar",
      lastName: "Hassan",
      email: "omar@example.com",
      phoneNumber: "+201001234567",
      workingCity: { id: "city-1", name: "Cairo", country: "Egypt" },
      status: "pending",
      availabilityStatus: "offline",
      accountStatus: "suspended",
      rating: 4.75,
      totalDeliveries: 12,
      createdAt: "2026-12-17T10:00:00.123Z",
    });
  });

  it("answers 0 for a missing rating or delivery count", () => {
    const fresh = { ...driver, rating: null, totalDeliveries: null } as unknown as DriverRow;

    const result = toAdminDriverSummary(fresh, adminUser, city);

    expect(result.rating).toBe(0);
    expect(result.totalDeliveries).toBe(0);
  });
});

describe("a stored picture key", () => {
  it("becomes a full URL in the driver's profile", () => {
    const withPicture = { ...driver, profileImageUrl: "drivers/driver-1/picture/a.png" } as unknown as DriverRow;

    expect(toDriverProfileResponse(withPicture, user, city, null).profileImageUrl).toMatch(
      /^https?:\/\/.+\/drivers\/driver-1\/picture\/a\.png$/,
    );
  });
});
