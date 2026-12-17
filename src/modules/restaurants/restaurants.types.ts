import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";
import type { CityResponse } from "../cities/index.js";

export type RestaurantRow = Scalars<Models.public_Restaurant>;
export type BranchRow = Scalars<Models.public_RestaurantBranch>;
type UserRow = Scalars<Models.identity_User>;
type CityRow = Scalars<Models.public_City>;

export type RestaurantUser = Pick<UserRow, "email" | "phoneNumber">;
export type BranchCity = Pick<CityRow, "id" | "name" | "country">;

export type RestaurantWithUserRow = RestaurantRow & { readonly user: RestaurantUser | null };
export type BranchWithCityRow = BranchRow & { readonly city: BranchCity | null };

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
