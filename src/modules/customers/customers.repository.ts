import { randomUUID } from "node:crypto";
import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import { nowTimestamp } from "../../common/timestamps.js";
import type { Models } from "../../prisma/contract.d.js";
import type { DbClient } from "../../prisma/db.js";
import type { Gender } from "./customers.types.js";

export type CustomerRow = Scalars<Models.public_Customer>;

type UserRow = Scalars<Models.identity_User>;

export type ProfileUser = Pick<
  UserRow,
  "email" | "phoneNumber" | "emailVerifiedAt"
>;

export type CustomerWithUserRow = CustomerRow & {
  readonly user: ProfileUser | null;
};

export interface NewCustomerProfile {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
}

export interface CustomerProfileChanges {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly profileImageUrl?: string | null;
  readonly dateOfBirth?: string | null;
  readonly gender?: Gender | null;
}

export class CustomersRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  async createProfile(
    data: NewCustomerProfile,
    client: DbClient = this.db,
  ): Promise<CustomerRow> {
    // customers.id has no database default.
    return client.orm.public.Customer.create({ id: randomUUID(), ...data });
  }

  async findByUserId(
    userId: string,
    client: DbClient = this.db,
  ): Promise<CustomerRow | null> {
    const customer = await client.orm.public.Customer.where({
      userId,
    }).first();
    return customer;
  }

  async findProfileByUserId(
    userId: string,
    client: DbClient = this.db,
  ): Promise<CustomerWithUserRow | null> {
    const customerWithUserRow = await client.orm.public.Customer.where({
      userId,
    })
      .where((customer) =>
        customer.user.some((user) => user.deletedAt.isNull()),
      )
      .include("user", (user) =>
        user.select("email", "phoneNumber", "emailVerifiedAt"),
      )
      .first();
    return customerWithUserRow;
  }

  async updateProfile(
    userId: string,
    changes: CustomerProfileChanges,
    client: DbClient = this.db,
  ): Promise<void> {
    await client.orm.public.Customer.where({ userId }).updateAndCount({
      ...changes,
      updatedAt: nowTimestamp(),
    });
  }
}
