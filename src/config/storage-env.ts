import "dotenv/config";
import { z } from "zod";

// Apart from env.ts, so storage-setup can run without the app's other secrets.
const storageEnvSchema = z.object({
  STORAGE_ENDPOINT: z.url("STORAGE_ENDPOINT must be a valid URL, e.g. http://localhost:8333"),
  STORAGE_REGION: z.string().min(1).default("us-east-1"),
  STORAGE_BUCKET: z.string().min(1, "STORAGE_BUCKET is required"),
  STORAGE_ACCESS_KEY: z.string().min(1, "STORAGE_ACCESS_KEY is required"),
  STORAGE_SECRET_KEY: z.string().min(1, "STORAGE_SECRET_KEY is required"),
});

export type StorageEnv = z.infer<typeof storageEnvSchema>;

export const storageEnv: StorageEnv = storageEnvSchema.parse(process.env);
