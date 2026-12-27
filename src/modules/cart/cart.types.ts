import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";

export type CartRow = Scalars<Models.public_ShoppingCart>;
export type CartLineRow = Scalars<Models.public_ShoppingCartItem>;
export type CartLineOptionRow = Scalars<Models.public_ShoppingCartItemOption>;

export type CartWithRestaurantRow = CartRow & { readonly restaurant: { readonly name: string } | null };

export type CartLineWithItemRow = CartLineRow & { readonly menuItem: { readonly name: string } | null };

export type CartLineOptionWithNamesRow = CartLineOptionRow & {
  readonly optionGroup: { readonly name: string } | null;
  readonly optionValue: { readonly name: string; readonly priceAdjustment: string } | null;
};

export interface CartContents {
  readonly cart: CartWithRestaurantRow;
  readonly lines: readonly CartLineWithItemRow[];
  readonly options: readonly CartLineOptionWithNamesRow[];
}

export interface ChosenOption {
  readonly optionGroupId: string;
  readonly optionValueId: string;
}

export interface NewCartLine {
  readonly menuItemId: string;
  readonly quantity: number;
  readonly unitPriceInCents: number;
  readonly specialInstructions: string | null;
  readonly options: readonly ChosenOption[];
}

export interface CartLineOptionResponse {
  readonly optionGroupId: string;
  readonly optionGroupName: string;
  readonly optionValueId: string;
  readonly optionValueName: string;
  readonly priceAdjustment: number;
}

export interface CartLineResponse {
  readonly id: string;
  readonly menuItemId: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalPrice: number;
  readonly specialInstructions: string | null;
  readonly options: readonly CartLineOptionResponse[];
  readonly isAvailable: boolean;
}

export interface CartResponse {
  readonly id: string;
  readonly restaurant: { readonly id: string; readonly name: string };
  readonly items: readonly CartLineResponse[];
  readonly itemCount: number;
  readonly subtotal: number;
  readonly updatedAt: string | null;
}
