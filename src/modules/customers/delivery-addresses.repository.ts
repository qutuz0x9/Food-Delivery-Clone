import { randomUUID } from "node:crypto";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import type {
  DeliveryAddressChanges,
  DeliveryAddressRow,
  DeliveryAddressWithCityRow,
  NewDeliveryAddress,
} from "./delivery-addresses.types.js";

const toNumeric = (value: number): DeliveryAddressRow["latitude"] => String(value) as DeliveryAddressRow["latitude"];

const toColumns = ({ latitude, longitude, ...fields }: DeliveryAddressChanges) => ({
  ...fields,
  ...(latitude === undefined ? {} : { latitude: toNumeric(latitude) }),
  ...(longitude === undefined ? {} : { longitude: toNumeric(longitude) }),
});

export class DeliveryAddressesRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findOwned(
    customerId: string,
    addressId: string,
    client: DbClient = this.db,
  ): Promise<DeliveryAddressWithCityRow | null> {
    const address = await client.orm.public.DeliveryAddress.where({ id: addressId, customerId })
      .include("city", (city) => city.select("id", "name", "country"))
      .first();
    return address;
  }

  async findAllOwned(customerId: string, client: DbClient = this.db): Promise<DeliveryAddressWithCityRow[]> {
    const addresses = await client.orm.public.DeliveryAddress.where({ customerId })
      .include("city", (city) => city.select("id", "name", "country"))
      .orderBy((address) => address.createdAt.desc())
      .orderBy((address) => address.id.asc())
      .all();
    // Prisma 8 can't order by a boolean column, so the default moves to the front here.
    return addresses.toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault));
  }

  async countOwned(customerId: string, client: DbClient = this.db): Promise<number> {
    const { total } = await client.orm.public.DeliveryAddress.where({ customerId }).aggregate((aggregate) => ({
      total: aggregate.count(),
    }));
    return total;
  }

  async create(
    { latitude, longitude, ...fields }: NewDeliveryAddress,
    client: DbClient = this.db,
  ): Promise<DeliveryAddressRow> {
    // delivery_addresses.id has no database default.
    return client.orm.public.DeliveryAddress.create({
      ...fields,
      id: randomUUID(),
      latitude: toNumeric(latitude),
      longitude: toNumeric(longitude),
    });
  }

  // NO KEY UPDATE, not UPDATE: it queues address writes for one customer but doesn't block
  // inserts elsewhere whose foreign key points at this customer row.
  async lockCustomer(customerId: string, tx: Tx): Promise<void> {
    const lock = this.db.raw.sql`SELECT id FROM public.customers WHERE id = ${customerId}::uuid FOR NO KEY UPDATE`
      .affectedCount()
      .build();
    await tx.execute(lock);
  }

  async clearDefault(customerId: string, client: DbClient = this.db): Promise<void> {
    await client.orm.public.DeliveryAddress.where({ customerId, isDefault: true }).updateAndCount({
      isDefault: false,
      updatedAt: nowTimestamp(),
    });
  }

  async updateOwned(
    customerId: string,
    addressId: string,
    changes: DeliveryAddressChanges,
    client: DbClient = this.db,
  ): Promise<number> {
    return client.orm.public.DeliveryAddress.where({ id: addressId, customerId }).updateAndCount({
      ...toColumns(changes),
      updatedAt: nowTimestamp(),
    });
  }

  async deleteOwned(customerId: string, addressId: string, client: DbClient = this.db): Promise<number> {
    return client.orm.public.DeliveryAddress.where({ id: addressId, customerId }).deleteAndCount();
  }
}
