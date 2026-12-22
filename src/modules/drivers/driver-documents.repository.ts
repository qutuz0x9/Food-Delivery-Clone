import { randomUUID } from "node:crypto";
import type { Db, DbClient, Tx } from "../../prisma/db.js";
import { DOCUMENT_STATUSES, type DriverDocumentRow, type NewDriverDocument } from "./drivers.types.js";

export class DriverDocumentsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async findByDriver(driverId: string, client: DbClient = this.db): Promise<DriverDocumentRow[]> {
    const documents = await client.orm.public.DriverDocument.where({ driverId })
      .orderBy([(document) => document.createdAt.desc(), (document) => document.id.desc()])
      .all();
    return documents;
  }

  async count(driverId: string, client: DbClient = this.db): Promise<number> {
    const { total } = await client.orm.public.DriverDocument.where({ driverId }).aggregate((aggregate) => ({
      total: aggregate.count(),
    }));
    return total;
  }

  async exists(driverId: string, documentId: string, client: DbClient = this.db): Promise<boolean> {
    const document = await client.orm.public.DriverDocument.where({ id: documentId, driverId }).select("id").first();
    return document !== null;
  }

  // Two reviews at once must each record the status they really replaced in audit_log.old_value.
  async lockOwned(driverId: string, documentId: string, tx: Tx): Promise<DriverDocumentRow | null> {
    const lock = this.db.raw.sql`
      SELECT id FROM public.driver_documents
      WHERE id = ${documentId}::uuid AND driver_id = ${driverId}::uuid
      FOR NO KEY UPDATE
    `
      .affectedCount()
      .build();
    const { affectedRows } = await tx.execute(lock);
    if (affectedRows === 0) return null;
    return tx.orm.public.DriverDocument.where({ id: documentId }).first();
  }

  async setStatus(
    documentId: string,
    status: DriverDocumentRow["status"],
    verifiedAt: DriverDocumentRow["verifiedAt"],
    client: DbClient = this.db,
  ): Promise<DriverDocumentRow | null> {
    return client.orm.public.DriverDocument.where({ id: documentId }).update({ status, verifiedAt });
  }

  async create(
    driverId: string,
    data: NewDriverDocument,
    fileKey: string,
    client: DbClient = this.db,
  ): Promise<DriverDocumentRow> {
    // driver_documents.id and status have no database default.
    return client.orm.public.DriverDocument.create({
      id: randomUUID(),
      driverId,
      documentType: data.documentType,
      fileUrl: fileKey,
      status: DOCUMENT_STATUSES.submitted,
      expiryDate: (data.expiryDate ?? null) as DriverDocumentRow["expiryDate"],
    });
  }

  // Raw SQL: the ORM's delete() selects first and then deletes by id only, so an admin could verify in between.
  async deleteUnlessVerified(driverId: string, documentId: string, client: DbClient = this.db): Promise<string | null> {
    const plan = this.db.raw.sql`
      DELETE FROM public.driver_documents
      WHERE id = ${documentId}::uuid
        AND driver_id = ${driverId}::uuid
        AND status <> ${DOCUMENT_STATUSES.verified}
      RETURNING file_url
    `
      .returnsRow({ file_url: "pg/text@1" })
      .build();

    // The db client runs a plan through its runtime; a transaction client runs it itself.
    const [deleted] = await ("runtime" in client ? client.runtime().query(plan) : client.query(plan));
    return deleted?.file_url ?? null;
  }
}
