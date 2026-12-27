import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";

export type MenuCategoryRow = Scalars<Models.public_MenuCategory>;
export type MenuItemRow = Scalars<Models.public_MenuItem>;
export type MenuItemImageRow = Scalars<Models.public_MenuItemImage>;
export type MenuItemOptionGroupRow = Scalars<Models.public_MenuItemOptionGroup>;
export type MenuItemOptionValueRow = Scalars<Models.public_MenuItemOptionValue>;
export type MenuItemWithCategoryRow = MenuItemRow & { readonly category: Pick<MenuCategoryRow, "name"> | null };

export interface NewMenuCategory {
  readonly name: string;
  readonly displayOrder?: number | null | undefined;
  readonly isActive?: boolean | undefined;
}

export interface MenuCategoryChanges {
  readonly name?: string;
  readonly displayOrder?: number | null;
  readonly isActive?: boolean;
}

export interface MenuCategoryResponse {
  readonly id: string;
  readonly name: string;
  readonly displayOrder: number | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface MenuItemFilters {
  readonly categoryId?: string | undefined;
  readonly search?: string | undefined;
  readonly isAvailable?: boolean | undefined;
  readonly isActive?: boolean | undefined;
}

export interface NewMenuItem {
  readonly categoryId: string;
  readonly name: string;
  readonly description?: string | null | undefined;
  readonly basePrice: number;
  readonly preparationTime?: number | null | undefined;
  readonly isAvailable?: boolean | undefined;
  readonly isActive?: boolean | undefined;
}

export interface MenuItemChanges {
  readonly categoryId?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly basePrice?: number;
  readonly preparationTime?: number | null;
  readonly isActive?: boolean;
  readonly isAvailable?: boolean;
}

export interface MenuItemSummaryResponse {
  readonly id: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly name: string;
  readonly basePrice: number;
  readonly isAvailable: boolean;
  readonly isActive: boolean;
  readonly preparationTime: number | null;
  readonly imageUrl: string | null;
}

export interface MenuItemImageResponse {
  readonly id: string;
  readonly imageUrl: string;
  readonly displayOrder: number | null;
}

export interface MenuItemOptionValueResponse {
  readonly id: string;
  readonly name: string;
  readonly priceAdjustment: number;
  readonly displayOrder: number | null;
}

export interface MenuItemOptionGroupResponse {
  readonly id: string;
  readonly name: string;
  readonly minSelection: number;
  readonly maxSelection: number;
  readonly isRequired: boolean;
  readonly values: readonly MenuItemOptionValueResponse[];
}

export interface MenuItemDetailResponse {
  readonly id: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly isAvailable: boolean;
  readonly isActive: boolean;
  readonly preparationTime: number | null;
  readonly images: readonly MenuItemImageResponse[];
  readonly optionGroups: readonly MenuItemOptionGroupResponse[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MenuItemExtras {
  readonly images: readonly MenuItemImageRow[];
  readonly optionGroups: readonly MenuItemOptionGroupRow[];
  readonly optionValues: readonly MenuItemOptionValueRow[];
}

export interface MenuItemAvailabilityResponse {
  readonly itemId: string;
  readonly isAvailable: boolean;
}

export interface NewOptionValue {
  readonly name: string;
  readonly priceAdjustment?: number | undefined;
  readonly displayOrder?: number | null | undefined;
}

export interface NewOptionGroup {
  readonly name: string;
  readonly minSelection?: number | undefined;
  readonly maxSelection?: number | undefined;
  readonly isRequired?: boolean | undefined;
}

export interface OptionGroupChanges {
  readonly name?: string;
  readonly minSelection?: number;
  readonly maxSelection?: number;
  readonly isRequired?: boolean;
}

export interface OptionValueChanges {
  readonly name?: string;
  readonly priceAdjustment?: number;
  readonly displayOrder?: number | null;
}

export interface PublicMenuItemFilters {
  readonly search?: string | undefined;
  readonly restaurantId?: string | undefined;
  readonly categoryId?: string | undefined;
  readonly minPrice?: number | undefined;
  readonly maxPrice?: number | undefined;
}

export interface PublicMenuItemRow {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: string;
  readonly isAvailable: boolean;
  readonly preparationTime: number | null;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly restaurantId: string;
  readonly restaurantName: string;
}

export interface PublicMenuItemSummaryResponse {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly isAvailable: boolean;
  readonly preparationTime: number | null;
  readonly imageUrl: string | null;
  readonly categoryId: string;
  readonly categoryName: string;
}

export interface PublicMenuCategoryResponse {
  readonly id: string;
  readonly name: string;
  readonly displayOrder: number | null;
  readonly items: readonly PublicMenuItemSummaryResponse[];
}

export interface PublicRestaurantMenuResponse {
  readonly restaurantId: string;
  readonly categories: readonly PublicMenuCategoryResponse[];
}

export interface PublicMenuItemSearchResultResponse {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly isAvailable: boolean;
  readonly preparationTime: number | null;
  readonly imageUrl: string | null;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly restaurantId: string;
  readonly restaurantName: string;
}

export interface PublicMenuItemDetailResponse {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly isAvailable: boolean;
  readonly preparationTime: number | null;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly restaurantId: string;
  readonly restaurantName: string;
  readonly images: readonly string[];
  readonly optionGroups: readonly MenuItemOptionGroupResponse[];
}

export interface OrderedMenuItem {
  readonly imageUrl: string | null;
  readonly isOrderable: boolean;
}
