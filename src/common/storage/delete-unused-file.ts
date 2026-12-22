import { logger } from "../../config/logger.js";
import type { FileStorage } from "./file-storage.js";
import { isExternalUrl } from "./public-file-url.js";

// An unused file only wastes space, so failing to delete one never fails the request.
export const deleteUnusedFile = async (storage: FileStorage, value: string): Promise<void> => {
  if (isExternalUrl(value)) return;
  try {
    await storage.delete(value);
  } catch (error) {
    logger.warn({ err: error, key: value }, "unused file could not be deleted");
  }
};
