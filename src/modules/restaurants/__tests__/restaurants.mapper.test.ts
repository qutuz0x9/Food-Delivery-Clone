import { describe, expect, it } from "vitest";
import {
  toAdminRestaurantDetail,
  toAdminRestaurantSummary,
  toCuisineResponse,
  toOperatingHourResponse,
  toPublicBranch,
  toPublicBranchSummary,
  toPublicOperatingHour,
  toPublicPromotion,
  toPublicRestaurantDetail,
  toPublicRestaurantSummary,
  toRestaurantBranchResponse,
  toRestaurantProfileResponse,
} from "../restaurants.mapper.js";
import type {
  BranchCity,
  BranchRow,
  CuisineRow,
  OperatingHourRow,
  PromotionRow,
  RestaurantRow,
} from "../restaurants.types.js";

const restaurantRow = {
  id: "restaurant-1",
  userId: "user-1",
  name: "Nile Grill House",
  description: "Grills.",
  logoUrl: null,
  coverImageUrl: null,
  status: "approved",
  minimumOrderAmount: "100.50",
  deliveryFee: "25.00",
  estimatedDeliveryTime: 35,
  ratingAverage: "4.50",
  ratingCount: 128,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: "2026-12-18 09:30:00",
} as unknown as RestaurantRow;

const branchRow = {
  id: "branch-1",
  restaurantId: "restaurant-1",
  cityId: "city-1",
  label: "Ramses Branch",
  street: "15 Ramses St",
  building: "Building 4",
  latitude: "-30.056100",
  longitude: "31.239400",
  availabilityStatus: "open",
  isActive: false,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: null,
} as unknown as BranchRow;

describe("toRestaurantBranchResponse", () => {
  it("turns the numeric coordinates into numbers and the timestamps into ISO strings, field by field", () => {
    const response = toRestaurantBranchResponse(branchRow, {
      id: "city-1",
      name: "Cairo",
      country: "Egypt",
    } as BranchCity);

    expect(response).toStrictEqual({
      id: "branch-1",
      label: "Ramses Branch",
      city: { id: "city-1", name: "Cairo", country: "Egypt" },
      street: "15 Ramses St",
      building: "Building 4",
      latitude: -30.0561,
      longitude: 31.2394,
      availabilityStatus: "open",
      isActive: false,
      createdAt: "2026-12-17T10:00:00.000Z",
      updatedAt: null,
    });
  });
});

describe("toRestaurantProfileResponse", () => {
  const user = { email: "contact@nilegrill.example.com", phoneNumber: "+201234567890" };

  it("turns the numeric amounts and rating into numbers and lists only the profile fields", () => {
    const response = toRestaurantProfileResponse(restaurantRow, user, []);

    expect(response).toStrictEqual({
      id: "restaurant-1",
      name: "Nile Grill House",
      description: "Grills.",
      email: "contact@nilegrill.example.com",
      phoneNumber: "+201234567890",
      logoUrl: null,
      coverImageUrl: null,
      status: "approved",
      minimumOrderAmount: 100.5,
      deliveryFee: 25,
      estimatedDeliveryTime: 35,
      ratingAverage: 4.5,
      ratingCount: 128,
      branches: [],
      createdAt: "2026-12-17T10:00:00.000Z",
      updatedAt: "2026-12-18T09:30:00.000Z",
    });
  });

  it("answers 0 for a null amount, rating or rating count", () => {
    const row = {
      ...restaurantRow,
      minimumOrderAmount: null,
      deliveryFee: null,
      ratingAverage: null,
      ratingCount: null,
    } as unknown as RestaurantRow;

    expect(toRestaurantProfileResponse(row, user, [])).toMatchObject({
      minimumOrderAmount: 0,
      deliveryFee: 0,
      ratingAverage: 0,
      ratingCount: 0,
    });
  });
});

const owner = { email: "contact@nilegrill.example.com", phoneNumber: "+201234567890", accountStatus: "suspended" as const };

describe("toAdminRestaurantSummary", () => {
  it("lists every field by name, turns numerics into numbers and the timestamp into ISO", () => {
    expect(toAdminRestaurantSummary(restaurantRow, owner, 4)).toStrictEqual({
      id: "restaurant-1",
      userId: "user-1",
      name: "Nile Grill House",
      email: "contact@nilegrill.example.com",
      phoneNumber: "+201234567890",
      status: "approved",
      accountStatus: "suspended",
      branchCount: 4,
      ratingAverage: 4.5,
      ratingCount: 128,
      createdAt: "2026-12-17T10:00:00.000Z",
    });
  });

  it("never copies other columns of the user it is given", () => {
    const leakyUser = { ...owner, passwordHash: "scrypt$secret", normalizedEmail: "x" } as typeof owner;

    expect(toAdminRestaurantSummary(restaurantRow, leakyUser, 0)).not.toHaveProperty("passwordHash");
  });
});

describe("toAdminRestaurantDetail", () => {
  it("adds the profile fields and counts the branches it is given", () => {
    const branch = toRestaurantBranchResponse(branchRow, { id: "city-1", name: "Cairo", country: "Egypt" } as BranchCity);

    const detail = toAdminRestaurantDetail(restaurantRow, owner, [branch]);

    expect(detail).toMatchObject({
      branchCount: 1,
      description: "Grills.",
      minimumOrderAmount: 100.5,
      deliveryFee: 25,
      estimatedDeliveryTime: 35,
      updatedAt: "2026-12-18T09:30:00.000Z",
    });
    expect(detail.branches).toStrictEqual([branch]);
    expect(Object.keys(detail).sort()).toEqual(
      [
        "accountStatus", "branchCount", "branches", "coverImageUrl", "createdAt", "deliveryFee", "description",
        "email", "estimatedDeliveryTime", "id", "logoUrl", "minimumOrderAmount", "name", "phoneNumber",
        "ratingAverage", "ratingCount", "status", "updatedAt", "userId",
      ].sort(),
    );
  });
});

describe("toOperatingHourResponse", () => {
  it("cuts the stored times to HH:mm and lists only the response fields", () => {
    const row = {
      id: "hour-1",
      branchId: "branch-1",
      dayOfWeek: 5,
      opensAt: "12:00:00",
      closesAt: "01:30:00",
      isClosed: false,
      createdAt: "2026-12-20 10:00:00",
      updatedAt: null,
    } as unknown as OperatingHourRow;

    const result = toOperatingHourResponse(row);

    expect(result).toStrictEqual({ id: "hour-1", dayOfWeek: 5, opensAt: "12:00", closesAt: "01:30", isClosed: false });
  });

  it("keeps null times of a closed day", () => {
    const row = { id: "hour-2", dayOfWeek: 6, opensAt: null, closesAt: null, isClosed: true } as unknown as OperatingHourRow;

    const result = toOperatingHourResponse(row);

    expect(result).toStrictEqual({ id: "hour-2", dayOfWeek: 6, opensAt: null, closesAt: null, isClosed: true });
  });
});

describe("toCuisineResponse", () => {
  it("lists only the response fields, with ISO timestamps", () => {
    const row = {
      id: "cuisine-1",
      restaurantId: "restaurant-1",
      name: "Grills",
      isActive: false,
      createdAt: "2026-12-20 10:00:00",
      updatedAt: "2026-12-20 11:30:00.5",
    } as unknown as CuisineRow;

    const result = toCuisineResponse(row);

    expect(result).toStrictEqual({
      id: "cuisine-1",
      name: "Grills",
      isActive: false,
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T11:30:00.500Z",
    });
  });

  it("keeps a null updatedAt", () => {
    const row = { id: "c", name: "Grills", isActive: true, createdAt: "2026-12-20 10:00:00", updatedAt: null } as unknown as CuisineRow;

    const result = toCuisineResponse(row);

    expect(result.updatedAt).toBeNull();
  });
});

describe("public restaurant mappers", () => {
  const city = { id: "city-1", name: "Cairo", country: "Egypt" } as BranchCity;

  it("toPublicBranchSummary omits isActive and timestamps", () => {
    expect(toPublicBranchSummary(branchRow, city)).toStrictEqual({
      id: "branch-1",
      label: "Ramses Branch",
      city: { id: "city-1", name: "Cairo", country: "Egypt" },
      street: "15 Ramses St",
      building: "Building 4",
      latitude: -30.0561,
      longitude: 31.2394,
      availabilityStatus: "open",
    });
  });

  it("toPublicOperatingHour formats HH:mm and omits id", () => {
    const hour = {
      id: "hour-1",
      branchId: "branch-1",
      dayOfWeek: 1,
      opensAt: "09:00:00",
      closesAt: "23:30:00",
      isClosed: false,
    } as unknown as OperatingHourRow;

    expect(toPublicOperatingHour(hour)).toStrictEqual({
      dayOfWeek: 1,
      opensAt: "09:00",
      closesAt: "23:30",
      isClosed: false,
    });
  });

  it("toPublicBranch attaches mapped operatingHours", () => {
    const hour = {
      id: "hour-1",
      dayOfWeek: 0,
      opensAt: null,
      closesAt: null,
      isClosed: true,
    } as unknown as OperatingHourRow;

    expect(toPublicBranch(branchRow, city, [hour])).toStrictEqual({
      id: "branch-1",
      label: "Ramses Branch",
      city: { id: "city-1", name: "Cairo", country: "Egypt" },
      street: "15 Ramses St",
      building: "Building 4",
      latitude: -30.0561,
      longitude: 31.2394,
      availabilityStatus: "open",
      operatingHours: [{ dayOfWeek: 0, opensAt: null, closesAt: null, isClosed: true }],
    });
  });

  it("toPublicPromotion converts discountValue and ISO timestamps and omits internal columns", () => {
    const promo = {
      id: "promo-1",
      restaurantId: "restaurant-1",
      title: "20% off",
      discountType: "percentage",
      discountValue: "20.50",
      startsAt: "2026-12-01 00:00:00",
      endsAt: "2026-12-31 23:59:59",
      isActive: true,
      createdAt: "2026-11-01 00:00:00",
      updatedAt: null,
    } as unknown as PromotionRow;

    expect(toPublicPromotion(promo)).toStrictEqual({
      id: "promo-1",
      title: "20% off",
      discountType: "percentage",
      discountValue: 20.5,
      startsAt: "2026-12-01T00:00:00.000Z",
      endsAt: "2026-12-31T23:59:59.000Z",
    });
  });

  it("toPublicRestaurantSummary exposes only public fields", () => {
    const branch = toPublicBranchSummary(branchRow, city);

    expect(toPublicRestaurantSummary(restaurantRow, ["Grills", "Mezze"], [branch])).toStrictEqual({
      id: "restaurant-1",
      name: "Nile Grill House",
      description: "Grills.",
      logoUrl: null,
      coverImageUrl: null,
      minimumOrderAmount: 100.5,
      deliveryFee: 25,
      estimatedDeliveryTime: 35,
      ratingAverage: 4.5,
      ratingCount: 128,
      cuisines: ["Grills", "Mezze"],
      branches: [branch],
    });
  });

  it("toPublicRestaurantDetail exposes only public fields with createdAt, branches and promotions", () => {
    const branch = toPublicBranch(branchRow, city, []);
    const promo = toPublicPromotion({
      id: "promo-1",
      title: "Free delivery",
      discountType: "free_shipping",
      discountValue: "0.00",
      startsAt: "2026-12-01 00:00:00",
      endsAt: "2026-12-31 23:59:59",
    } as unknown as PromotionRow);

    expect(toPublicRestaurantDetail(restaurantRow, ["Grills"], [branch], [promo])).toStrictEqual({
      id: "restaurant-1",
      name: "Nile Grill House",
      description: "Grills.",
      logoUrl: null,
      coverImageUrl: null,
      minimumOrderAmount: 100.5,
      deliveryFee: 25,
      estimatedDeliveryTime: 35,
      ratingAverage: 4.5,
      ratingCount: 128,
      cuisines: ["Grills"],
      branches: [branch],
      activePromotions: [promo],
      createdAt: "2026-12-17T10:00:00.000Z",
    });
  });
});

describe("logoUrl", () => {
  const withLogo = { ...restaurantRow, logoUrl: "restaurants/restaurant-1/logo/a.png" } as RestaurantRow;

  it.each([
    ["toRestaurantProfileResponse", () => toRestaurantProfileResponse(withLogo, owner, [])],
    ["toAdminRestaurantDetail", () => toAdminRestaurantDetail(withLogo, owner, [])],
    ["toPublicRestaurantSummary", () => toPublicRestaurantSummary(withLogo, [], [])],
    ["toPublicRestaurantDetail", () => toPublicRestaurantDetail(withLogo, [], [], [])],
  ])("%s answers a full URL for a stored key", (_name, map) => {
    expect(map().logoUrl).toMatch(/^https?:\/\/.+\/restaurants\/restaurant-1\/logo\/a\.png$/);
  });
});
