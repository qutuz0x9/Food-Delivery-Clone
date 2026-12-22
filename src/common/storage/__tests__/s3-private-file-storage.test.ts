import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { S3PrivateFileStorage } from "../s3-private-file-storage.js";

const clientFor = (endpoint: string): S3Client =>
  new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: "access", secretAccessKey: "very-secret" },
  });

const storage = new S3PrivateFileStorage(
  clientFor("http://storage:8333"),
  clientFor("http://localhost:8333"),
  "private-files",
);

describe("S3PrivateFileStorage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T10:00:00.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("signs a link to the key in the private bucket, for the browser's address and 5 minutes", async () => {
    const url = new URL(await storage.signedUrl("drivers/1/documents/a.pdf", "national_id.pdf"));

    expect(url.origin).toBe("http://localhost:8333");
    expect(url.pathname).toBe("/private-files/drivers/1/documents/a.pdf");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261222T100000Z");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("makes the file a download under the given name, and forbids caching it", async () => {
    const url = new URL(await storage.signedUrl("drivers/1/documents/a.pdf", "national_id.pdf"));

    expect(url.searchParams.get("response-content-disposition")).toBe('attachment; filename="national_id.pdf"');
    expect(url.searchParams.get("response-cache-control")).toBe("private, no-store");
  });

  it("never puts the secret key in the link", async () => {
    expect(await storage.signedUrl("a.pdf", "a.pdf")).not.toContain("very-secret");
  });
});
