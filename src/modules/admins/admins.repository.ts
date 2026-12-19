import { nowTimestamp } from "../../common/timestamps.js";
import type { DbClient } from "../../prisma/db.js";
import type { AdminProfileChanges, AdminWithUserRow } from "./admins.types.js";

export class AdminsRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  async findByUserId(userId: string, client: DbClient = this.db): Promise<AdminWithUserRow | null> {
    const admin = await client.orm.public.Admin.where({ userId })
      .where((a) => a.user.some((user) => user.deletedAt.isNull()))
      .include("user", (user) => user.select("email", "phoneNumber"))
      .first();
    return admin;
  }

  async updateProfile(userId: string, changes: AdminProfileChanges, client: DbClient = this.db): Promise<void> {
    await client.orm.public.Admin.where({ userId }).updateAndCount({
      ...changes,
      updatedAt: nowTimestamp(),
    });
  }
}
