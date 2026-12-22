import { GetObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PrivateFileStorage } from "./file-storage.js";
import { S3FileStorage } from "./s3-file-storage.js";

const SIGNED_URL_SECONDS = 5 * 60;

export class S3PrivateFileStorage extends S3FileStorage implements PrivateFileStorage {
  private readonly signingClient: S3Client;
  private readonly privateBucket: string;

  // The host is part of the signature, so links are signed for the address the browser uses.
  constructor(client: S3Client, signingClient: S3Client, bucket: string) {
    super(client, bucket);
    this.signingClient = signingClient;
    this.privateBucket = bucket;
  }

  // Always a download: a PDF opened in the browser can run a script.
  async signedUrl(key: string, downloadName: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.privateBucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${downloadName}"`,
      ResponseCacheControl: "private, no-store",
    });
    return getSignedUrl(this.signingClient, command, { expiresIn: SIGNED_URL_SECONDS });
  }
}
