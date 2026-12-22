import { randomUUID } from "node:crypto";
import { deleteUnusedFile } from "../../common/storage/delete-unused-file.js";
import type { FileStorage } from "../../common/storage/file-storage.js";
import { publicFileUrl } from "../../common/storage/public-file-url.js";
import type { UploadedImage } from "../../middlewares/upload-image.js";
import type { TransactionRunner } from "../../prisma/db.js";
import { DriverNotFoundError } from "./drivers.errors.js";
import type { DriversRepository } from "./drivers.repository.js";

export class DriverPictureService {
  private readonly db: TransactionRunner;
  private readonly driversRepository: DriversRepository;
  private readonly publicFiles: FileStorage;

  constructor(db: TransactionRunner, driversRepository: DriversRepository, publicFiles: FileStorage) {
    this.db = db;
    this.driversRepository = driversRepository;
    this.publicFiles = publicFiles;
  }

  // Same order as the restaurant logo: store the new file, save its key, then delete the old file.
  async replace(userId: string, image: UploadedImage): Promise<string> {
    const driver = await this.driversRepository.findByUserId(userId);
    if (!driver) throw new DriverNotFoundError();
    const newPicture = `drivers/${driver.id}/picture/${randomUUID()}.${image.extension}`;
    await this.publicFiles.put(newPicture, image.body, image.contentType);

    const oldPicture = await this.save(driver.id, newPicture);
    if (oldPicture !== null) await deleteUnusedFile(this.publicFiles, oldPicture);
    return publicFileUrl(newPicture);
  }

  private async save(driverId: string, newPicture: string): Promise<string | null> {
    try {
      return await this.db.transaction(async (tx) => {
        await this.driversRepository.lockById(driverId, tx);
        const oldPicture = await this.driversRepository.findProfileImage(driverId, tx);
        await this.driversRepository.updateProfileImage(driverId, newPicture, tx);
        return oldPicture;
      });
    } catch (error) {
      await deleteUnusedFile(this.publicFiles, newPicture);
      throw error;
    }
  }
}
