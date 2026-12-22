import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UploadedDocument } from "../../../middlewares/upload-document.js";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import type { AuditActor, AuditEntry, AuditService } from "../../audit/index.js";
import type { DriverDocumentsRepository } from "../driver-documents.repository.js";
import { DriverDocumentsService } from "../driver-documents.service.js";
import {
  DriverDocumentExpiredError,
  DriverDocumentLimitReachedError,
  DriverDocumentNotFoundError,
  DriverDocumentStatusUnchangedError,
  DriverDocumentVerifiedError,
  DriverNotFoundError,
} from "../drivers.errors.js";
import type { DriversRepository } from "../drivers.repository.js";
import type { AdminDriverRow, DriverDocumentRow, DriverWithRelationsRow, NewDriverDocument } from "../drivers.types.js";

const file: UploadedDocument = { body: Buffer.from("%PDF-"), contentType: "application/pdf", extension: "pdf" };

const documentRow = (overrides: Partial<Record<keyof DriverDocumentRow, unknown>> = {}): DriverDocumentRow =>
  ({
    id: "document-1",
    driverId: "driver-1",
    documentType: "national_id",
    fileUrl: "drivers/driver-1/documents/a.pdf",
    status: "submitted",
    expiryDate: null,
    verifiedAt: null,
    createdAt: "2026-12-22 10:00:00",
    ...overrides,
  }) as unknown as DriverDocumentRow;

const setup = () => {
  const tx = { label: "tx" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };
  const drivers = {
    findByUserId: vi.fn(
      async (_userId: string): Promise<DriverWithRelationsRow | null> =>
        ({ id: "driver-1" }) as unknown as DriverWithRelationsRow,
    ),
    findSummaryForAdmin: vi.fn(
      async (_driverId: string, _client?: DbClient): Promise<AdminDriverRow | null> =>
        ({ id: "driver-1" }) as unknown as AdminDriverRow,
    ),
    lockById: vi.fn(async (_driverId: string, _tx: Tx): Promise<void> => undefined),
  };
  const documents = {
    findByDriver: vi.fn(async (_driverId: string): Promise<DriverDocumentRow[]> => [documentRow()]),
    count: vi.fn(async (_driverId: string, _client?: DbClient): Promise<number> => 0),
    exists: vi.fn(async (_driverId: string, _documentId: string): Promise<boolean> => false),
    create: vi.fn(
      async (_driverId: string, data: NewDriverDocument, fileUrl: string, _client?: DbClient): Promise<DriverDocumentRow> =>
        documentRow({ documentType: data.documentType, expiryDate: data.expiryDate ?? null, fileUrl }),
    ),
    lockOwned: vi.fn(
      async (_driverId: string, _documentId: string, _tx: Tx): Promise<DriverDocumentRow | null> => documentRow(),
    ),
    setStatus: vi.fn(
      async (
        _documentId: string,
        status: string,
        verifiedAt: string | null,
        _client?: DbClient,
      ): Promise<DriverDocumentRow | null> =>
        documentRow({ status, verifiedAt: verifiedAt === null ? null : "2026-12-22 10:00:00" }),
    ),
    deleteUnlessVerified: vi.fn(
      async (_driverId: string, _documentId: string): Promise<string | null> => "drivers/driver-1/documents/a.pdf",
    ),
  };
  const files = {
    put: vi.fn(async (_key: string, _body: Buffer, _contentType: string): Promise<void> => undefined),
    delete: vi.fn(async (_key: string): Promise<void> => undefined),
    signedUrl: vi.fn(async (key: string, name: string): Promise<string> => `https://signed.example.com/${key}?name=${name}`),
  };
  const audit = {
    record: vi.fn(async (_actor: AuditActor, _entry: AuditEntry, _tx: DbClient): Promise<void> => undefined),
  };
  const service = new DriverDocumentsService(
    db as unknown as TransactionRunner,
    drivers as unknown as DriversRepository,
    documents as unknown as DriverDocumentsRepository,
    files,
    audit as unknown as AuditService,
  );
  return { service, tx, db, drivers, documents, files, audit };
};

describe("DriverDocumentsService", () => {
  describe("list", () => {
    it("answers only the caller's documents, each with a signed link named after its type", async () => {
      const { service, documents, files } = setup();

      const result = await service.list("user-1");

      expect(documents.findByDriver).toHaveBeenCalledExactlyOnceWith("driver-1");
      expect(files.signedUrl).toHaveBeenCalledExactlyOnceWith("drivers/driver-1/documents/a.pdf", "national_id.pdf");
      expect(result).toStrictEqual([
        {
          id: "document-1",
          documentType: "national_id",
          fileUrl: "https://signed.example.com/drivers/driver-1/documents/a.pdf?name=national_id.pdf",
          status: "submitted",
          expiryDate: null,
          verifiedAt: null,
          createdAt: "2026-12-22T10:00:00.000Z",
        },
      ]);
    });

    it("returns a full URL outside our storage as it is", async () => {
      const { service, documents, files } = setup();
      documents.findByDriver.mockResolvedValueOnce([
        documentRow({ fileUrl: "https://files.example.com/id.pdf", verifiedAt: "2026-12-22 11:00:00" }),
      ]);

      const [document] = await service.list("user-1");

      expect(document).toMatchObject({
        fileUrl: "https://files.example.com/id.pdf",
        verifiedAt: "2026-12-22T11:00:00.000Z",
      });
      expect(files.signedUrl).not.toHaveBeenCalled();
    });

    it("throws DriverNotFoundError and signs nothing when the caller has no driver profile", async () => {
      const { service, drivers, documents, files } = setup();
      drivers.findByUserId.mockResolvedValueOnce(null);

      await expect(service.list("user-1")).rejects.toThrow(DriverNotFoundError);

      expect(documents.findByDriver).not.toHaveBeenCalled();
      expect(files.signedUrl).not.toHaveBeenCalled();
    });
  });

  describe("upload", () => {
    it("stores the file, saves its key under the driver's lock, and answers a signed link", async () => {
      const { service, tx, drivers, documents, files } = setup();
      const data = { documentType: "passport", expiryDate: "2030-01-01" } as const;

      const result = await service.upload("user-1", file, data);

      const key = files.put.mock.calls[0]?.[0] ?? "";
      expect(key).toMatch(/^drivers\/driver-1\/documents\/[0-9a-f-]{36}\.pdf$/);
      expect(files.put).toHaveBeenCalledExactlyOnceWith(key, file.body, "application/pdf");
      expect(drivers.lockById).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
      expect(documents.count).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
      expect(documents.create).toHaveBeenCalledExactlyOnceWith("driver-1", data, key, tx);
      expect(result.fileUrl).toBe(`https://signed.example.com/${key}?name=passport.pdf`);
      expect(files.delete).not.toHaveBeenCalled();
    });

    it("stores before the transaction, and locks before it counts", async () => {
      const { service, db, drivers, documents, files } = setup();
      const steps: string[] = [];
      files.put.mockImplementation(async () => void steps.push("store"));
      db.transaction.mockImplementation(async (callback) => {
        steps.push("begin");
        return callback({} as Tx);
      });
      drivers.lockById.mockImplementation(async () => void steps.push("lock"));
      documents.count.mockImplementation(async () => {
        steps.push("count");
        return 0;
      });

      await service.upload("user-1", file, { documentType: "passport" });

      expect(steps).toStrictEqual(["store", "begin", "lock", "count"]);
    });

    it("accepts the 20th document", async () => {
      const { service, documents } = setup();
      documents.count.mockResolvedValueOnce(19);

      await service.upload("user-1", file, { documentType: "passport" });

      expect(documents.create).toHaveBeenCalledTimes(1);
    });

    it("throws DriverDocumentLimitReachedError for the 21st, saves no row and deletes the new file", async () => {
      const { service, documents, files } = setup();
      documents.count.mockResolvedValueOnce(20);

      await expect(service.upload("user-1", file, { documentType: "passport" })).rejects.toThrow(
        DriverDocumentLimitReachedError,
      );

      expect(documents.create).not.toHaveBeenCalled();
      expect(files.delete).toHaveBeenCalledExactlyOnceWith(files.put.mock.calls[0]?.[0]);
    });

    it("throws DriverNotFoundError and stores nothing when the caller has no driver profile", async () => {
      const { service, drivers, files } = setup();
      drivers.findByUserId.mockResolvedValueOnce(null);

      await expect(service.upload("user-1", file, { documentType: "passport" })).rejects.toThrow(DriverNotFoundError);

      expect(files.put).not.toHaveBeenCalled();
    });

    it("never starts the transaction when storing the file fails", async () => {
      const { service, db, files } = setup();
      files.put.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.upload("user-1", file, { documentType: "passport" })).rejects.toThrow("storage down");

      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe("remove", () => {
    it("deletes the caller's row, then its file", async () => {
      const { service, documents, files } = setup();

      await service.remove("user-1", "document-1");

      expect(documents.deleteUnlessVerified).toHaveBeenCalledExactlyOnceWith("driver-1", "document-1");
      expect(files.delete).toHaveBeenCalledExactlyOnceWith("drivers/driver-1/documents/a.pdf");
    });

    it.each([
      ["DriverDocumentVerifiedError when the caller's document is verified", true, DriverDocumentVerifiedError],
      ["DriverDocumentNotFoundError when the caller has no such document", false, DriverDocumentNotFoundError],
    ])("throws %s, and keeps the file", async (_name, exists, error) => {
      const { service, documents, files } = setup();
      documents.deleteUnlessVerified.mockResolvedValueOnce(null);
      documents.exists.mockResolvedValueOnce(exists);

      await expect(service.remove("user-1", "document-1")).rejects.toThrow(error);

      expect(documents.exists).toHaveBeenCalledExactlyOnceWith("driver-1", "document-1");
      expect(files.delete).not.toHaveBeenCalled();
    });

    it("throws DriverNotFoundError and deletes nothing when the caller has no driver profile", async () => {
      const { service, drivers, documents } = setup();
      drivers.findByUserId.mockResolvedValueOnce(null);

      await expect(service.remove("user-1", "document-1")).rejects.toThrow(DriverNotFoundError);

      expect(documents.deleteUnlessVerified).not.toHaveBeenCalled();
    });

    it("resolves when the row is gone but the file can't be deleted", async () => {
      const { service, files } = setup();
      files.delete.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.remove("user-1", "document-1")).resolves.toBeUndefined();
    });
  });

  describe("review", () => {
    const actor: AuditActor = { userId: "admin-1", ipAddress: "203.0.113.7", userAgent: "unknown", requestId: "req-1" };
    const EARLIER = "2026-12-01 08:00:00";
    const NOW = "2026-12-22T10:00:00.000Z";

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date(NOW) });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("locks the document, changes it and audits old and new, all in one transaction, then answers a signed link", async () => {
      const { service, tx, db, drivers, documents, files, audit } = setup();

      const result = await service.review("driver-1", "document-1", "verified", actor);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(drivers.findSummaryForAdmin).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
      expect(documents.lockOwned).toHaveBeenCalledExactlyOnceWith("driver-1", "document-1", tx);
      expect(documents.setStatus).toHaveBeenCalledExactlyOnceWith("document-1", "verified", NOW, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
          action: "driver.document.review",
          entityName: "driver_documents",
          entityId: "document-1",
          oldValue: { driverId: "driver-1", status: "submitted" },
          newValue: { driverId: "driver-1", status: "verified" },
        },
        tx,
      );
      expect(files.signedUrl).toHaveBeenCalledExactlyOnceWith("drivers/driver-1/documents/a.pdf", "national_id.pdf");
      expect(result).toMatchObject({ id: "document-1", status: "verified", verifiedAt: NOW });
    });

    it.each([
      ["submitted", null, "rejected", null],
      ["submitted", null, "expired", null],
      ["pending", null, "verified", NOW],
      ["verified", EARLIER, "rejected", null],
      ["verified", EARLIER, "expired", EARLIER],
      ["rejected", null, "verified", NOW],
      ["expired", EARLIER, "verified", NOW],
    ] as const)("moves %s (verified at %s) to %s with verifiedAt %s", async (from, verifiedAt, to, expected) => {
      const { service, tx, documents } = setup();
      documents.lockOwned.mockResolvedValueOnce(documentRow({ status: from, verifiedAt }));

      await service.review("driver-1", "document-1", to, actor);

      expect(documents.setStatus).toHaveBeenCalledExactlyOnceWith("document-1", to, expected, tx);
    });

    it.each(["2026-12-22", "2030-01-01", null])("verifies a document with the expiry date %j", async (expiryDate) => {
      const { service, documents } = setup();
      documents.lockOwned.mockResolvedValueOnce(documentRow({ expiryDate }));

      await service.review("driver-1", "document-1", "verified", actor);

      expect(documents.setStatus).toHaveBeenCalledTimes(1);
    });

    it("throws DriverDocumentExpiredError when verifying a document that expired yesterday, and changes nothing", async () => {
      const { service, documents, audit } = setup();
      documents.lockOwned.mockResolvedValueOnce(documentRow({ expiryDate: "2026-12-21" }));

      await expect(service.review("driver-1", "document-1", "verified", actor)).rejects.toThrow(DriverDocumentExpiredError);

      expect(documents.setStatus).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it.each(["rejected", "expired"] as const)("still marks a document that expired yesterday as %s", async (status) => {
      const { service, documents } = setup();
      documents.lockOwned.mockResolvedValueOnce(documentRow({ expiryDate: "2026-12-21" }));

      await service.review("driver-1", "document-1", status, actor);

      expect(documents.setStatus).toHaveBeenCalledTimes(1);
    });

    it("throws DriverDocumentStatusUnchangedError for the same status, and changes nothing", async () => {
      const { service, documents, audit } = setup();
      documents.lockOwned.mockResolvedValueOnce(documentRow({ status: "verified", verifiedAt: EARLIER }));

      await expect(service.review("driver-1", "document-1", "verified", actor)).rejects.toThrow(
        DriverDocumentStatusUnchangedError,
      );

      expect(documents.setStatus).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("throws DriverNotFoundError for an unknown or deleted driver, and never looks for the document", async () => {
      const { service, drivers, documents } = setup();
      drivers.findSummaryForAdmin.mockResolvedValueOnce(null);

      await expect(service.review("driver-9", "document-1", "verified", actor)).rejects.toThrow(DriverNotFoundError);

      expect(documents.lockOwned).not.toHaveBeenCalled();
    });

    it("throws DriverDocumentNotFoundError when the driver has no such document, and audits nothing", async () => {
      const { service, documents, audit } = setup();
      documents.lockOwned.mockResolvedValueOnce(null);

      await expect(service.review("driver-1", "document-9", "verified", actor)).rejects.toThrow(DriverDocumentNotFoundError);

      expect(documents.setStatus).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
