import { S3Client } from "@aws-sdk/client-s3";
import { storageEnv } from "../../config/storage-env.js";

const createClient = (endpoint: string): S3Client =>
  new S3Client({
    endpoint,
    region: storageEnv.STORAGE_REGION,
    // The bucket goes in the path: a local server has no bucket.localhost domain.
    forcePathStyle: true,
    credentials: { accessKeyId: storageEnv.STORAGE_ACCESS_KEY, secretAccessKey: storageEnv.STORAGE_SECRET_KEY },
    // Without throwOnRequestTimeout the SDK only logs a warning and keeps waiting for a silent storage.
    requestHandler: { connectionTimeout: 3_000, requestTimeout: 10_000, throwOnRequestTimeout: true },
    maxAttempts: 2,
  });

export const s3Client: S3Client = createClient(storageEnv.STORAGE_ENDPOINT);
export const s3SigningClient: S3Client = createClient(
  storageEnv.STORAGE_SIGNING_ENDPOINT ?? storageEnv.STORAGE_ENDPOINT,
);
