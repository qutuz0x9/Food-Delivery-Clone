import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";
import type { CityResponse } from "../cities/index.js";

export type RestaurantRow = Scalars<Models.public_Restaurant>;
export type BranchRow = Scalars<Models.public_RestaurantBranch>;
export type OperatingHourRow = Scalars<Models.public_RestaurantOperatingHour>;
export type CuisineRow = Scalars<Models.public_RestaurantCategory>;
export type PromotionRow = Scalars<Models.public_RestaurantPromotion>;
type UserRow = Scalars<Models.identity_User>;
type CityRow = Scalars<Models.public_City>;

export type RestaurantUser = Pick<UserRow, "email" | "phoneNumber">;
export type RestaurantAdminUser = Pick<UserRow, "email" | "phoneNumber" | "accountStatus">;
export type AccountStatus = UserRow["accountStatus"];
export type BranchCity = Pick<CityRow, "id" | "name" | "country">;

export type RestaurantWithUserRow = RestaurantRow & { readonly user: RestaurantUser | null };
export type BranchWithCityRow = BranchRow & { readonly city: BranchCity | null };
export type AdminRestaurantRow = RestaurantRow & { readonly user: RestaurantAdminUser | null; readonly branches: number };
export type AdminRestaurantDetailRow = RestaurantRow & { readonly user: RestaurantAdminUser | null };

export const RESTAURANT_STATUSES = { pending: "pending", approved: "approved", rejected: "rejected" } as const;

export const BRANCH_AVAILABILITY_STATUSES = { open: "open", closed: "closed", busy: "busy" } as const;

export interface NewBranch {
  readonly label: string;
  readonly cityId: string;
  readonly street: string;
  readonly building?: string | null | undefined;
  readonly latitude: number;
  readonly longitude: number;
}

export type BranchAvailabilityStatus = (typeof BRANCH_AVAILABILITY_STATUSES)[keyof typeof BRANCH_AVAILABILITY_STATUSES];

export interface BranchChanges {
  readonly label?: string;
  readonly cityId?: string;
  readonly street?: string;
  readonly building?: string | null;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly isActive?: boolean;
  readonly availabilityStatus?: BranchAvailabilityStatus;
}

export interface BranchAvailabilityResponse {
  readonly branchId: string;
  readonly availabilityStatus: BranchAvailabilityStatus;
}

export interface OperatingHourInput {
  readonly dayOfWeek: number;
  readonly opensAt?: string | null | undefined;
  readonly closesAt?: string | null | undefined;
  readonly isClosed: boolean;
}

export interface OperatingHourChanges {
  readonly opensAt?: string | null;
  readonly closesAt?: string | null;
  readonly isClosed?: boolean;
}

export interface OperatingHourResponse {
  readonly id: string;
  readonly dayOfWeek: number;
  readonly opensAt: string | null;
  readonly closesAt: string | null;
  readonly isClosed: boolean;
}

export interface NewCuisine {
  readonly name: string;
  readonly isActive?: boolean | undefined;
}

export interface CuisineChanges {
  readonly name?: string;
  readonly isActive?: boolean;
}

export interface CuisineResponse {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

export interface NewRestaurant {
  readonly userId: string;
  readonly name: string;
  readonly description?: string | null | undefined;
}

export interface NewRestaurantProfile extends NewRestaurant {
  readonly branch: NewBranch;
}

export interface RestaurantProfileChanges {
  readonly name?: string;
  readonly description?: string | null;
  readonly minimumOrderAmount?: number;
  readonly deliveryFee?: number;
  readonly estimatedDeliveryTime?: number;
}

export interface RestaurantBranchResponse {
  readonly id: string;
  readonly label: string;
  readonly city: CityResponse;
  readonly street: string;
  readonly building: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly availabilityStatus: BranchRow["availabilityStatus"];
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

export interface RestaurantProfileResponse {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly email: string;
  readonly phoneNumber: string;
  readonly logoUrl: string | null;
  readonly coverImageUrl: string | null;
  readonly status: RestaurantRow["status"];
  readonly minimumOrderAmount: number;
  readonly deliveryFee: number;
  readonly estimatedDeliveryTime: number | null;
  readonly ratingAverage: number;
  readonly ratingCount: number;
  readonly branches: readonly RestaurantBranchResponse[];
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

export interface RegisteredRestaurantResponse {
  readonly restaurant: Pick<RestaurantProfileResponse, "id" | "name" | "email" | "phoneNumber" | "status" | "createdAt">;
  readonly branch: RestaurantBranchResponse;
}

export interface AdminRestaurantFilters {
  readonly search?: string | undefined;
  readonly status?: NonNullable<RestaurantRow["status"]> | undefined;
  readonly accountStatus?: UserRow["accountStatus"] | undefined;
  readonly cityId?: string | undefined;
}

export interface AdminRestaurantSummary {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly phoneNumber: string;
  readonly status: RestaurantRow["status"];
  readonly accountStatus: UserRow["accountStatus"];
  readonly branchCount: number;
  readonly ratingAverage: number;
  readonly ratingCount: number;
  readonly createdAt: string;
}

export interface AdminRestaurantDetail extends AdminRestaurantSummary {
  readonly description: string | null;
  readonly logoUrl: string | null;
  readonly coverImageUrl: string | null;
  readonly minimumOrderAmount: number;
  readonly deliveryFee: number;
  readonly estimatedDeliveryTime: number | null;
  readonly branches: readonly RestaurantBranchResponse[];
  readonly updatedAt: string | null;
}

export const REGISTRATION_DECISIONS = {
  approve: { status: RESTAURANT_STATUSES.approved, action: "restaurant.approve" },
  reject: { status: RESTAURANT_STATUSES.rejected, action: "restaurant.reject" },
} as const;

export type RegistrationDecision = keyof typeof REGISTRATION_DECISIONS;

export const RESTAURANT_AUDIT_ENTITY = "restaurants";

export const PUBLIC_RESTAURANT_SORTS = {
  rating_desc: "rating_desc",
  delivery_time_asc: "delivery_time_asc",
  delivery_fee_asc: "delivery_fee_asc",
  name_asc: "name_asc",
} as const;

export type PublicRestaurantSort = (typeof PUBLIC_RESTAURANT_SORTS)[keyof typeof PUBLIC_RESTAURANT_SORTS];

export interface PublicRestaurantFilters {
  readonly search?: string | undefined;
  readonly cityId?: string | undefined;
  readonly cuisine?: string | undefined;
  readonly availabilityStatus?: BranchAvailabilityStatus | undefined;
  readonly minRating?: number | undefined;
  readonly maxDeliveryFee?: number | undefined;
  readonly sort: PublicRestaurantSort;
}

export interface PublicBranchSummary {
  readonly id: string;
  readonly label: string;
  readonly city: CityResponse;
  readonly street: string;
  readonly building: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly availabilityStatus: BranchRow["availabilityStatus"];
}

export interface PublicOperatingHour {
  readonly dayOfWeek: number;
  readonly opensAt: string | null;
  readonly closesAt: string | null;
  readonly isClosed: boolean;
}

export interface PublicBranch extends PublicBranchSummary {
  readonly operatingHours: readonly PublicOperatingHour[];
}

export interface PublicPromotionResponse {
  readonly id: string;
  readonly title: string;
  readonly discountType: PromotionRow["discountType"];
  readonly discountValue: number;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface PublicRestaurantSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly logoUrl: string | null;
  readonly coverImageUrl: string | null;
  readonly minimumOrderAmount: number;
  readonly deliveryFee: number;
  readonly estimatedDeliveryTime: number | null;
  readonly ratingAverage: number;
  readonly ratingCount: number;
  readonly cuisines: readonly string[];
  readonly branches: readonly PublicBranchSummary[];
}

export interface PublicRestaurantDetail {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly logoUrl: string | null;
  readonly coverImageUrl: string | null;
  readonly minimumOrderAmount: number;
  readonly deliveryFee: number;
  readonly estimatedDeliveryTime: number | null;
  readonly ratingAverage: number;
  readonly ratingCount: number;
  readonly cuisines: readonly string[];
  readonly branches: readonly PublicBranch[];
  readonly activePromotions: readonly PublicPromotionResponse[];
  readonly createdAt: string;
}

export interface PublicRestaurantSummaryRow {
  readonly restaurant: RestaurantRow;
  readonly branches: readonly BranchWithCityRow[];
  readonly cuisines: readonly string[];
}

export interface PublicBranchWithHoursRow {
  readonly branch: BranchWithCityRow;
  readonly operatingHours: readonly OperatingHourRow[];
}

export interface PublicRestaurantDetailRow {
  readonly restaurant: RestaurantRow;
  readonly branches: readonly PublicBranchWithHoursRow[];
  readonly cuisines: readonly string[];
  readonly activePromotions: readonly PromotionRow[];
}
