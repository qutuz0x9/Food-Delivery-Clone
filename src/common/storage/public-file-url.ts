import { publicFilesEnv } from "../../config/public-files-env.js";

// The seed stores full URLs of files that aren't in our storage.
export const isExternalUrl = (value: string): boolean => /^https?:\/\//i.test(value);

export const publicFileUrl = (value: string): string =>
  isExternalUrl(value) ? value : `${publicFilesEnv.STORAGE_PUBLIC_URL}/${value}`;

export const publicFileUrlOrNull = (value: string | null): string | null =>
  value === null ? null : publicFileUrl(value);
