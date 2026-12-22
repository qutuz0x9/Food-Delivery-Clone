import { randomUUID } from "node:crypto";
import { deleteUnusedFile } from "../../common/storage/delete-unused-file.js";
import type { PrivateFileStorage } from "../../common/storage/file-storage.js";
import { isExternalUrl } from "../../common/storage/public-file-url.js";
import type { UploadedDocument } from "../../middlewares/upload-document.js";
import type { TransactionRunner } from "../../prisma/db.js";
import type { DriverDocumentsRepository } from "./driver-documents.repository.js";
import {
  DriverDocumentLimitReachedError,
  DriverDocumentNotFoundError,
  DriverDocumentVerifiedError,
  DriverNotFoundError,
  MAX_DOCUMENTS_PER_DRIVER,
} from "./drivers.errors.js";
import { toDriverDocumentResponse } from "./drivers.mapper.js";
import type { DriversRepository } from "./drivers.repository.js";
import type { DriverDocumentResponse, DriverDocumentRow, NewDriverDocument } from "./drivers.types.js";

export class DriverDocumentsService {
  private readonly db: TransactionRunner;
  private readonly driversRepository: DriversRepository;
  private readonly documentsRepository: DriverDocumentsRepository;
  private readonly privateFiles: PrivateFileStorage;

  constructor(
    db: TransactionRunner,
    driversRepository: DriversRepository,
    documentsRepository: DriverDocumentsRepository,
    privateFiles: PrivateFileStorage,
  ) {
    this.db = db;
    this.driversRepository = driversRepository;
    this.documentsRepository = documentsRepository;
    this.privateFiles = privateFiles;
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
