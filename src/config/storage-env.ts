import "dotenv/config";
import { z } from "zod";

// Apart from env.ts, so storage-setup can run without the app's other secrets.
const storageEnvSchema = z
  .object({
    STORAGE_ENDPOINT: z.url("STORAGE_ENDPOINT must be a valid URL, e.g. http://localhost:8333"),
    STORAGE_REGION: z.string().min(1).default("us-east-1"),
    STORAGE_BUCKET: z.string().min(1, "STORAGE_BUCKET is required"),
    STORAGE_PRIVATE_BUCKET: z.string("STORAGE_PRIVATE_BUCKET is required").min(1, "STORAGE_PRIVATE_BUCKET is required"),
    // The storage's address as a browser sees it, when it differs from STORAGE_ENDPOINT (as in Docker).
    STORAGE_SIGNING_ENDPOINT: z.url("STORAGE_SIGNING_ENDPOINT must be a valid URL").optional(),
    STORAGE_ACCESS_KEY: z.string().min(1, "STORAGE_ACCESS_KEY is required"),
    STORAGE_SECRET_KEY: z.string().min(1, "STORAGE_SECRET_KEY is required"),
  })
  .refine((env) => env.STORAGE_PRIVATE_BUCKET !== env.STORAGE_BUCKET, {
    error: "STORAGE_PRIVATE_BUCKET must not be the public STORAGE_BUCKET: private files would be public",
    path: ["STORAGE_PRIVATE_BUCKET"],
  });

export type StorageEnv = z.infer<typeof storageEnvSchema>;

export const storageEnv: StorageEnv = storageEnvSchema.parse(process.env);
