import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { AuditValue } from "../audit/index.js";
import type { CityRow } from "./cities.repository.js";
import type { AdminCityResponse, CityResponse } from "./cities.types.js";

export const toCityResponse = (city: CityRow): CityResponse => ({
  id: city.id,
  name: city.name,
  country: city.country,
});

export const toAdminCityResponse = (city: CityRow): AdminCityResponse => ({
  id: city.id,
  name: city.name,
  country: city.country,
  isActive: city.isActive,
  createdAt: parseUtcTimestamp(city.createdAt).toISOString(),
});

export const toCityAuditValue = (city: CityRow): AuditValue => ({
  name: city.name,
  country: city.country,
  isActive: city.isActive,
});
