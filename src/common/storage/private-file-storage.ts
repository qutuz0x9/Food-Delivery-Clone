import { storageEnv } from "../../config/storage-env.js";
import type { PrivateFileStorage } from "./file-storage.js";
import { s3Client, s3SigningClient } from "./s3-client.js";
import { S3PrivateFileStorage } from "./s3-private-file-storage.js";

export const privateFileStorage: PrivateFileStorage = new S3PrivateFileStorage(
  s3Client,
  s3SigningClient,
  storageEnv.STORAGE_PRIVATE_BUCKET,
);
