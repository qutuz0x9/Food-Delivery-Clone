import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";
import type { CityResponse } from "../cities/index.js";

export type DriverRow = Scalars<Models.public_Driver>;
export type DriverVehicleRow = Scalars<Models.public_DriverVehicle>;
type UserRow = Scalars<Models.identity_User>;
type CityRow = Scalars<Models.public_City>;

export type DriverUser = Pick<UserRow, "email" | "phoneNumber">;
export type DriverAdminUser = Pick<UserRow, "email" | "phoneNumber" | "accountStatus">;
export type DriverCity = Pick<CityRow, "id" | "name" | "country">;

export type DriverWithRelationsRow = DriverRow & {
  readonly user: DriverUser | null;
  readonly workingCity: DriverCity | null;
};

export type AdminDriverRow = DriverRow & {
  readonly user: DriverAdminUser | null;
  readonly workingCity: DriverCity | null;
};

export const VEHICLE_TYPES = {
  car: "car",
  motorcycle: "motorcycle",
  scooter: "scooter",
  bicycle: "bicycle",
  van: "van",
  truck: "truck",
} as const;

export type VehicleType = (typeof VEHICLE_TYPES)[keyof typeof VEHICLE_TYPES];

export const DRIVER_STATUSES = { pending: "pending", active: "active", inactive: "inactive" } as const;

export type DriverStatus = (typeof DRIVER_STATUSES)[keyof typeof DRIVER_STATUSES];

export const DRIVER_AUDIT = { entityName: "drivers", setStatus: "driver.status.update" } as const;

export const DRIVER_AVAILABILITY_STATUSES = {
  available: "available",
  busy: "busy",
  offline: "offline",
  onBreak: "on_break",
} as const;

export interface NewVehicle {
  readonly vehicleType: VehicleType;
  readonly brand: string;
  readonly model: string;
  readonly color?: string | null | undefined;
  readonly plateNumber?: string | null | undefined;
  readonly manufactureYear?: number | null | undefined;
  readonly insuranceExpiryDate?: string | null | undefined;
}

export interface NewDriverProfile {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly dateOfBirth: string;
  readonly nationalId: string;
  readonly licenseNumber: string;
  readonly licenseExpiryDate: string;
  readonly workingCityId: string;
  readonly vehicle: NewVehicle;
}

export interface DriverProfileChanges {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly dateOfBirth?: string;
  readonly licenseNumber?: string;
  readonly licenseExpiryDate?: string;
  readonly workingCityId?: string;
}

export interface DriverVehicleResponse {
  readonly id: string;
  readonly vehicleType: VehicleType;
  readonly brand: string;
  readonly model: string;
  readonly color: string | null;
  readonly plateNumber: string | null;
  readonly manufactureYear: number | null;
  readonly insuranceExpiryDate: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface DriverProfileResponse {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phoneNumber: string;
  readonly dateOfBirth: string;
  readonly profileImageUrl: string | null;
  readonly nationalId: string;
  readonly licenseNumber: string;
  readonly licenseExpiryDate: string;
  readonly workingCity: CityResponse;
  readonly status: DriverRow["status"];
  readonly availabilityStatus: DriverRow["availabilityStatus"];
  readonly rating: number;
  readonly totalDeliveries: number;
  readonly vehicle: DriverVehicleResponse | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminDriverSummary {
  readonly id: string;
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phoneNumber: string;
  readonly workingCity: CityResponse;
  readonly status: DriverStatus;
  readonly availabilityStatus: DriverRow["availabilityStatus"];
  readonly accountStatus: DriverAdminUser["accountStatus"];
  readonly rating: number;
  readonly totalDeliveries: number;
  readonly createdAt: string;
}
