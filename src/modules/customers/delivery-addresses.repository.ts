import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Models } from "../../prisma/contract.d.js";
import type { Db, DbClient, Tx } from "../../prisma/db.js";

export type DeliveryAddressRow = Scalars<Models.public_DeliveryAddress>;

type CityRow = Scalars<Models.public_City>;

export type AddressCity = Pick<CityRow, "id" | "name" | "country">;

export type DeliveryAddressWithCityRow = DeliveryAddressRow & {
  readonly city: AddressCity | null;
};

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

type Coordinate = DeliveryAddressRow["latitude"];

const toNumeric = (value: number): Coordinate => String(value) as Coordinate;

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

  // NO KEY UPDATE, not UPDATE: it queues default changes for one customer but doesn't block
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
