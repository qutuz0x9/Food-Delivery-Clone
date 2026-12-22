import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const load = async () => (await import("../storage-env.js")).storageEnv;

describe("storageEnv", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("STORAGE_ENDPOINT", "http://localhost:8333");
    vi.stubEnv("STORAGE_BUCKET", "public-files");
    vi.stubEnv("STORAGE_PRIVATE_BUCKET", "private-files");
    vi.stubEnv("STORAGE_ACCESS_KEY", "access");
    vi.stubEnv("STORAGE_SECRET_KEY", "secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("loads two different buckets", async () => {
    await expect(load()).resolves.toMatchObject({ STORAGE_BUCKET: "public-files", STORAGE_PRIVATE_BUCKET: "private-files" });
  });

  it("refuses to load when the private bucket is the public one", async () => {
    vi.stubEnv("STORAGE_PRIVATE_BUCKET", "public-files");

    await expect(load()).rejects.toThrow("private files would be public");
  });
});
