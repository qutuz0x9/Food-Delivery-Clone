import type { CityResponse } from "../cities/index.js";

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
