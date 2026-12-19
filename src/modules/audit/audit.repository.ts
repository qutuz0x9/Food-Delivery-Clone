import type { DbClient } from "../../prisma/db.js";
import type { NewAuditLog } from "./audit.types.js";

export class AuditRepository {
  private readonly db: DbClient;

  constructor(db: DbClient) {
    this.db = db;
  }

  async create(entry: NewAuditLog, client: DbClient = this.db): Promise<void> {
    await client.orm.identity.AuditLog.create(entry);
  }
}
