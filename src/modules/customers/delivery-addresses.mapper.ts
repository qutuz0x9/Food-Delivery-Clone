import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { AddressCity, DeliveryAddressRow } from "./delivery-addresses.repository.js";
import type { DeliveryAddressResponse } from "./delivery-addresses.types.js";

export const toDeliveryAddressResponse = (
  address: DeliveryAddressRow,
  city: AddressCity,
): DeliveryAddressResponse => ({
  id: address.id,
  label: address.label,
  recipientName: address.recipientName,
  phoneNumber: address.phoneNumber,
  streetAddress: address.streetAddress,
  city: { id: city.id, name: city.name, country: city.country },
  state: address.state,
  postalCode: address.postalCode,
  latitude: Number(address.latitude),
  longitude: Number(address.longitude),
  isDefault: address.isDefault,
  createdAt: parseUtcTimestamp(address.createdAt).toISOString(),
  updatedAt: address.updatedAt === null ? null : parseUtcTimestamp(address.updatedAt).toISOString(),
});
