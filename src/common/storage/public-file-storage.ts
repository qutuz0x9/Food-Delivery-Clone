import { storageEnv } from "../../config/storage-env.js";
import type { FileStorage } from "./file-storage.js";
import { s3Client } from "./s3-client.js";
import { S3FileStorage } from "./s3-file-storage.js";

export const publicFileStorage: FileStorage = new S3FileStorage(s3Client, storageEnv.STORAGE_BUCKET);
