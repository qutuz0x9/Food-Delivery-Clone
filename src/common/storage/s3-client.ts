import { S3Client } from "@aws-sdk/client-s3";
import { storageEnv } from "../../config/storage-env.js";

export const s3Client: S3Client = new S3Client({
  endpoint: storageEnv.STORAGE_ENDPOINT,
  region: storageEnv.STORAGE_REGION,
  // The bucket goes in the path: a local server has no bucket.localhost domain.
  forcePathStyle: true,
  credentials: { accessKeyId: storageEnv.STORAGE_ACCESS_KEY, secretAccessKey: storageEnv.STORAGE_SECRET_KEY },
  // Without throwOnRequestTimeout the SDK only logs a warning and keeps waiting for a silent storage.
  requestHandler: { connectionTimeout: 3_000, requestTimeout: 10_000, throwOnRequestTimeout: true },
  maxAttempts: 2,
});
