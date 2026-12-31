import { publicFileUrlOrNull } from "../../common/storage/public-file-url.js";
import { parseUtcTimestamp } from "../../common/timestamps.js";
import type {
  AdminDriverSummary,
  DriverAdminUser,
  DriverAvailabilityResponse,
  DriverCity,
  DriverDocumentResponse,
  DriverDocumentRow,
  DriverAvailabilityRow,
  DriverProfileResponse,
  DriverRow,
  DriverUser,
  DriverVehicleResponse,
  DriverVehicleRow,
} from "./drivers.types.js";

const toIsoString = (timestamp: string): string => parseUtcTimestamp(timestamp).toISOString();

export const toDriverAvailabilityResponse = (driver: DriverAvailabilityRow): DriverAvailabilityResponse => ({
  status: driver.status,
  availabilityStatus: driver.availabilityStatus,
});

export const toDriverVehicleResponse = (vehicle: DriverVehicleRow): DriverVehicleResponse => ({
  id: vehicle.id,
  vehicleType: vehicle.vehicleType,
  brand: vehicle.brand,
  model: vehicle.model,
  color: vehicle.color,
  plateNumber: vehicle.plateNumber,
  manufactureYear: vehicle.manufactureYear,
  insuranceExpiryDate: vehicle.insuranceExpiryDate,
  isActive: vehicle.isActive,
  createdAt: toIsoString(vehicle.createdAt),
});

export const toDriverProfileResponse = (
  driver: DriverRow,
  user: DriverUser,
  city: DriverCity,
  vehicle: DriverVehicleRow | null,
): DriverProfileResponse => ({
  id: driver.id,
  firstName: driver.firstName,
  lastName: driver.lastName,
  email: user.email,
  phoneNumber: user.phoneNumber,
  dateOfBirth: driver.dateOfBirth,
  profileImageUrl: publicFileUrlOrNull(driver.profileImageUrl),
  nationalId: driver.nationalId,
  licenseNumber: driver.licenseNumber,
  licenseExpiryDate: driver.licenseExpiryDate,
  workingCity: { id: city.id, name: city.name, country: city.country },
  status: driver.status,
  availabilityStatus: driver.availabilityStatus,
  rating: Number(driver.rating ?? 0),
  totalDeliveries: driver.totalDeliveries ?? 0,
  vehicle: vehicle === null ? null : toDriverVehicleResponse(vehicle),
  createdAt: toIsoString(driver.createdAt),
  updatedAt: toIsoString(driver.updatedAt),
});

export const toDriverDocumentResponse = (document: DriverDocumentRow, fileUrl: string): DriverDocumentResponse => ({
  id: document.id,
  documentType: document.documentType,
  fileUrl,
  status: document.status,
  expiryDate: document.expiryDate,
  verifiedAt: document.verifiedAt === null ? null : toIsoString(document.verifiedAt),
  createdAt: toIsoString(document.createdAt),
});

export const toAdminDriverSummary = (driver: DriverRow, user: DriverAdminUser, city: DriverCity): AdminDriverSummary => ({
  id: driver.id,
  userId: driver.userId,
  firstName: driver.firstName,
  lastName: driver.lastName,
  email: user.email,
  phoneNumber: user.phoneNumber,
  workingCity: { id: city.id, name: city.name, country: city.country },
  status: driver.status,
  availabilityStatus: driver.availabilityStatus,
  accountStatus: user.accountStatus,
  rating: Number(driver.rating ?? 0),
  totalDeliveries: driver.totalDeliveries ?? 0,
  createdAt: toIsoString(driver.createdAt),
});
