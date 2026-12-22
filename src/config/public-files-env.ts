import "dotenv/config";
import { z } from "zod";

const publicUrl = z
  .url("STORAGE_PUBLIC_URL must be a valid URL, e.g. http://localhost:8333/food-delivery-public")
  .transform((url) => url.replace(/\/+$/, ""));

// Holds no secret and has a dev default, so mappers and their tests can load it. Production must set it.
const publicFilesEnvSchema = z.object({
  STORAGE_PUBLIC_URL:
    process.env["NODE_ENV"] === "production"
      ? publicUrl
      : publicUrl.default("http://localhost:8333/food-delivery-public"),
});

export type PublicFilesEnv = z.infer<typeof publicFilesEnvSchema>;

export const publicFilesEnv: PublicFilesEnv = publicFilesEnvSchema.parse(process.env);
