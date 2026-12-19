export interface CityResponse {
  readonly id: string;
  readonly name: string;
  readonly country: string;
}

export interface AdminCityResponse extends CityResponse {
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface NewCity {
  readonly name: string;
  readonly country: string;
}

export interface CityChanges {
  readonly name?: string | undefined;
  readonly country?: string | undefined;
  readonly isActive?: boolean | undefined;
}

export const CITY_AUDIT = { entityName: "cities", create: "city.create", update: "city.update" } as const;
