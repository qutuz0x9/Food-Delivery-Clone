import { randomUUID } from "node:crypto";
import { deleteUnusedFile } from "../../common/storage/delete-unused-file.js";
import type { PrivateFileStorage } from "../../common/storage/file-storage.js";
import { isExternalUrl } from "../../common/storage/public-file-url.js";
import { nowTimestamp, todayUtcDate } from "../../common/timestamps.js";
import type { UploadedDocument } from "../../middlewares/upload-document.js";
import type { TransactionRunner } from "../../prisma/db.js";
import type { AuditActor, AuditService } from "../audit/index.js";
import type { DriverDocumentsRepository } from "./driver-documents.repository.js";
import {
  DriverDocumentExpiredError,
  DriverDocumentLimitReachedError,
  DriverDocumentNotFoundError,
  DriverDocumentStatusUnchangedError,
  DriverDocumentVerifiedError,
  DriverNotFoundError,
  MAX_DOCUMENTS_PER_DRIVER,
} from "./drivers.errors.js";
import { toDriverDocumentResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import {
  DOCUMENT_STATUSES,
  DRIVER_DOCUMENT_AUDIT,
  type DriverDocumentResponse,
  type DriverDocumentRow,
  type NewDriverDocument,
} from "./drivers.types.js";
import type { ReviewDriverDocumentInput } from "./drivers.validation.js";

type ReviewStatus = ReviewDriverDocumentInput["status"];

const verifiedAtAfter = (status: ReviewStatus, current: DriverDocumentRow): DriverDocumentRow["verifiedAt"] => {
  if (status === DOCUMENT_STATUSES.verified) return nowTimestamp();
  return status === DOCUMENT_STATUSES.rejected ? null : current.verifiedAt;
};

const hasExpired = ({ expiryDate }: DriverDocumentRow): boolean => expiryDate !== null && expiryDate < todayUtcDate();

export class DriverDocumentsService {
  private readonly db: TransactionRunner;
  private readonly driversRepository: DriversRepository;
  private readonly documentsRepository: DriverDocumentsRepository;
  private readonly privateFiles: PrivateFileStorage;
  private readonly auditService: AuditService;

  constructor(
    db: TransactionRunner,
    driversRepository: DriversRepository,
    documentsRepository: DriverDocumentsRepository,
    privateFiles: PrivateFileStorage,
    auditService: AuditService,
  ) {
    this.db = db;
    this.driversRepository = driversRepository;
    this.documentsRepository = documentsRepository;
    this.privateFiles = privateFiles;
    this.auditService = auditService;
  }

  async list(userId: string): Promise<DriverDocumentResponse[]> {
    const driverId = await this.requireDriverId(userId);
    const documents = await this.documentsRepository.findByDriver(driverId);
    return Promise.all(documents.map((document) => this.toResponse(document)));
  }

  async upload(userId: string, file: UploadedDocument, data: NewDriverDocument): Promise<DriverDocumentResponse> {
    const driverId = await this.requireDriverId(userId);
    const key = `drivers/${driverId}/documents/${randomUUID()}.${file.extension}`;
    await this.privateFiles.put(key, file.body, file.contentType);
    return this.toResponse(await this.save(driverId, data, key));
  }

  async remove(userId: string, documentId: string): Promise<void> {
    const driverId = await this.requireDriverId(userId);
    const key = await this.documentsRepository.deleteUnlessVerified(driverId, documentId);
    if (key === null) {
      throw (await this.documentsRepository.exists(driverId, documentId))
        ? new DriverDocumentVerifiedError()
        : new DriverDocumentNotFoundError();
    }
    await deleteUnusedFile(this.privateFiles, key);
  }

  async review(
    driverId: string,
    documentId: string,
    status: ReviewStatus,
    actor: AuditActor,
  ): Promise<DriverDocumentResponse> {
    const reviewed = await this.db.transaction(async (tx) => {
      if (!(await this.driversRepository.findSummaryForAdmin(driverId, tx))) throw new DriverNotFoundError();
      const current = await this.documentsRepository.lockOwned(driverId, documentId, tx);
      if (!current) throw new DriverDocumentNotFoundError();
      if (current.status === status) throw new DriverDocumentStatusUnchangedError();
      if (status === DOCUMENT_STATUSES.verified && hasExpired(current)) throw new DriverDocumentExpiredError();

      const updated = await this.documentsRepository.setStatus(documentId, status, verifiedAtAfter(status, current), tx);
      if (!updated) throw new DriverDocumentNotFoundError();
      // The driver may delete the document later, so the audit row also says whose it was.
      await this.auditService.record(
        actor,
        {
          action: DRIVER_DOCUMENT_AUDIT.review,
          entityName: DRIVER_DOCUMENT_AUDIT.entityName,
          entityId: documentId,
          oldValue: { driverId, status: current.status },
          newValue: { driverId, status },
        },
        tx,
      );
      return updated;
    });
    return this.toResponse(reviewed);
  }

  private async requireDriverId(userId: string): Promise<string> {
    const driver = await this.driversRepository.findByUserId(userId);
    if (!driver) throw new DriverNotFoundError();
    return driver.id;
  }

  private async save(driverId: string, data: NewDriverDocument, key: string): Promise<DriverDocumentRow> {
    try {
      return await this.db.transaction(async (tx) => {
        // Uploads of one driver wait here, so the count stays true until the insert.
        await this.driversRepository.lockById(driverId, tx);
        const count = await this.documentsRepository.count(driverId, tx);
        if (count >= MAX_DOCUMENTS_PER_DRIVER) throw new DriverDocumentLimitReachedError();
        return this.documentsRepository.create(driverId, data, key, tx);
      });
    } catch (error) {
      await deleteUnusedFile(this.privateFiles, key);
      throw error;
    }
  }

  private async toResponse(document: DriverDocumentRow): Promise<DriverDocumentResponse> {
    const { fileUrl, documentType } = document;
    if (isExternalUrl(fileUrl)) return toDriverDocumentResponse(document, fileUrl);
    const extension = fileUrl.slice(fileUrl.lastIndexOf(".") + 1);
    return toDriverDocumentResponse(document, await this.privateFiles.signedUrl(fileUrl, `${documentType}.${extension}`));
  }
}
