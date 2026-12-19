import { randomUUID } from "node:crypto";
import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import { CityAlreadyExistsError } from "./cities.errors.js";
import type { CityChanges, NewCity } from "./cities.types.js";

export type CityRow = Scalars<Models.public_City>;

type CityName = CityRow["name"];

// ILIKE treats % and _ as wildcards: escape them so the lookup is a plain case-insensitive equality.
const exactPattern = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

const isDuplicateCity = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { sqlState, constraint } = error as { sqlState?: unknown; constraint?: unknown };
  return sqlState === "23505" && constraint === "cities_name_country_key";
};

const toChangedColumns = (changes: CityChanges) => ({
  ...(changes.name === undefined ? {} : { name: changes.name as CityName }),
  ...(changes.country === undefined ? {} : { country: changes.country as CityRow["country"] }),
  ...(changes.isActive === undefined ? {} : { isActive: changes.isActive }),
});

export class CitiesRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findActive(client: DbClient = this.db): Promise<CityRow[]> {
    const cities = await client.orm.public.City.where({ isActive: true })
      .orderBy((city) => city.name.asc())
      .orderBy((city) => city.country.asc())
      .all();

    return cities;
  }

  async findAll(client: DbClient = this.db): Promise<CityRow[]> {
    const cities = await client.orm.public.City.orderBy((city) => city.name.asc())
      .orderBy((city) => city.country.asc())
      .all();
    return cities;
  }

  async isActive(cityId: string, client: DbClient = this.db): Promise<boolean> {
    const city = await client.orm.public.City.where({ id: cityId, isActive: true }).select("id").first();
    return city !== null;
  }

  async findById(cityId: string, client: DbClient = this.db): Promise<CityRow | null> {
    const city = await client.orm.public.City.where({ id: cityId }).first();
    return city;
  }

  async existsWithNameAndCountry(
    name: string,
    country: string,
    excludeCityId: string | null,
    client: DbClient = this.db,
  ): Promise<boolean> {
    const city = await client.orm.public.City.where((c) => c.name.ilike(exactPattern(name)))
      .where((c) => c.country.ilike(exactPattern(country)))
      .where((c) => (excludeCityId === null ? c.id.isNotNull() : c.id.neq(excludeCityId)))
      .select("id")
      .first();
    return city !== null;
  }

  // Two updates at once must each record the row they really changed in audit_log.old_value.
  async lockById(cityId: string, tx: Tx): Promise<void> {
    const lock = this.db.raw.sql`SELECT id FROM public.cities WHERE id = ${cityId}::uuid FOR NO KEY UPDATE`
      .affectedCount()
      .build();
    await tx.execute(lock);
  }

  async create(city: NewCity, client: DbClient = this.db): Promise<CityRow> {
    try {
      return await client.orm.public.City.create({
        id: randomUUID(),
        name: city.name as CityName,
        country: city.country as CityRow["country"],
        isActive: true,
      });
    } catch (error) {
      throw isDuplicateCity(error) ? new CityAlreadyExistsError() : error;
    }
  }

  async update(cityId: string, changes: CityChanges, client: DbClient = this.db): Promise<void> {
    try {
      await client.orm.public.City.where({ id: cityId }).updateAndCount(toChangedColumns(changes));
    } catch (error) {
      throw isDuplicateCity(error) ? new CityAlreadyExistsError() : error;
    }
  }
}
