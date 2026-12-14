import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";
import type { CityResponse } from "../cities/index.js";

export type DeliveryAddressRow = Scalars<Models.public_DeliveryAddress>;

type CityRow = Scalars<Models.public_City>;

export type AddressCity = Pick<CityRow, "id" | "name" | "country">;

export type DeliveryAddressWithCityRow = DeliveryAddressRow & {
  readonly city: AddressCity | null;
};

export interface NewDeliveryAddress {
  readonly customerId: string;
  readonly label: string;
  readonly recipientName: string;
  readonly phoneNumber: string;
  readonly streetAddress: string;
  readonly cityId: string;
  readonly state: string | null;
  readonly postalCode: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly isDefault: boolean;
}

export interface DeliveryAddressChanges {
  readonly label?: string;
  readonly recipientName?: string;
  readonly phoneNumber?: string;
  readonly streetAddress?: string;
  readonly cityId?: string;
  readonly state?: string | null;
  readonly postalCode?: string | null;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly isDefault?: boolean;
}

export interface DeliveryAddressResponse {
  readonly id: string;
  readonly label: string;
  readonly recipientName: string;
  readonly phoneNumber: string;
  readonly streetAddress: string;
  readonly city: CityResponse;
  readonly state: string | null;
  readonly postalCode: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly isDefault: boolean;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}
