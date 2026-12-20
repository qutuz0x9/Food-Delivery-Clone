import { parseUtcTimestamp } from "../../common/timestamps.js";
import type {
  AdminRestaurantDetail,
  AdminRestaurantSummary,
  BranchCity,
  BranchRow,
  CuisineResponse,
  CuisineRow,
  OperatingHourResponse,
  OperatingHourRow,
  RestaurantBranchResponse,
  RestaurantProfileResponse,
  RestaurantRow,
  RestaurantAdminUser,
  RestaurantUser,
} from "./restaurants.types.js";

const toIsoString = (timestamp: string): string => parseUtcTimestamp(timestamp).toISOString();

export const toRestaurantBranchResponse = (branch: BranchRow, city: BranchCity): RestaurantBranchResponse => ({
  id: branch.id,
  label: branch.label,
  city: { id: city.id, name: city.name, country: city.country },
  street: branch.street,
  building: branch.building,
  latitude: Number(branch.latitude),
  longitude: Number(branch.longitude),
  availabilityStatus: branch.availabilityStatus,
  isActive: branch.isActive,
  createdAt: toIsoString(branch.createdAt),
  updatedAt: branch.updatedAt === null ? null : toIsoString(branch.updatedAt),
});

export const toCuisineResponse = (cuisine: CuisineRow): CuisineResponse => ({
  id: cuisine.id,
  name: cuisine.name,
  isActive: cuisine.isActive,
  createdAt: toIsoString(cuisine.createdAt),
  updatedAt: cuisine.updatedAt === null ? null : toIsoString(cuisine.updatedAt),
});

const HOURS_AND_MINUTES = 5;

const toHoursAndMinutes = (time: string | null): string | null => (time === null ? null : time.slice(0, HOURS_AND_MINUTES));

export const toOperatingHourResponse = (hour: OperatingHourRow): OperatingHourResponse => ({
  id: hour.id,
  dayOfWeek: hour.dayOfWeek,
  opensAt: toHoursAndMinutes(hour.opensAt),
  closesAt: toHoursAndMinutes(hour.closesAt),
  isClosed: hour.isClosed,
});

export const toRestaurantProfileResponse = (
  restaurant: RestaurantRow,
  user: RestaurantUser,
  branches: readonly RestaurantBranchResponse[],
): RestaurantProfileResponse => ({
  id: restaurant.id,
  name: restaurant.name,
  description: restaurant.description,
  email: user.email,
  phoneNumber: user.phoneNumber,
  logoUrl: restaurant.logoUrl,
  coverImageUrl: restaurant.coverImageUrl,
  status: restaurant.status,
  minimumOrderAmount: Number(restaurant.minimumOrderAmount ?? 0),
  deliveryFee: Number(restaurant.deliveryFee ?? 0),
  estimatedDeliveryTime: restaurant.estimatedDeliveryTime,
  ratingAverage: Number(restaurant.ratingAverage ?? 0),
  ratingCount: restaurant.ratingCount ?? 0,
  branches,
  createdAt: toIsoString(restaurant.createdAt),
  updatedAt: restaurant.updatedAt === null ? null : toIsoString(restaurant.updatedAt),
});

export const toAdminRestaurantSummary = (
  restaurant: RestaurantRow,
  user: RestaurantAdminUser,
  branchCount: number,
): AdminRestaurantSummary => ({
  id: restaurant.id,
  userId: restaurant.userId,
  name: restaurant.name,
  email: user.email,
  phoneNumber: user.phoneNumber,
  status: restaurant.status,
  accountStatus: user.accountStatus,
  branchCount,
  ratingAverage: Number(restaurant.ratingAverage ?? 0),
  ratingCount: restaurant.ratingCount ?? 0,
  createdAt: toIsoString(restaurant.createdAt),
});

export const toAdminRestaurantDetail = (
  restaurant: RestaurantRow,
  user: RestaurantAdminUser,
  branches: readonly RestaurantBranchResponse[],
): AdminRestaurantDetail => ({
  ...toAdminRestaurantSummary(restaurant, user, branches.length),
  description: restaurant.description,
  logoUrl: restaurant.logoUrl,
  coverImageUrl: restaurant.coverImageUrl,
  minimumOrderAmount: Number(restaurant.minimumOrderAmount ?? 0),
  deliveryFee: Number(restaurant.deliveryFee ?? 0),
  estimatedDeliveryTime: restaurant.estimatedDeliveryTime,
  branches,
  updatedAt: restaurant.updatedAt === null ? null : toIsoString(restaurant.updatedAt),
});
