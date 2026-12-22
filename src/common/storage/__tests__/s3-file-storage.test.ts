import { DeleteObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import { S3FileStorage } from "../s3-file-storage.js";

const setup = () => {
  const send = vi.fn(async (_command: unknown): Promise<unknown> => ({}));
  return { send, storage: new S3FileStorage({ send } as unknown as S3Client, "public-files") };
};

describe("S3FileStorage", () => {
  it("puts the file in its bucket under the key, with the content type", async () => {
    const { send, storage } = setup();
    const body = Buffer.from("image bytes");

    await storage.put("logo/a.png", body, "image/png");

    const command = send.mock.calls[0]?.[0] as PutObjectCommand;
    expect(send).toHaveBeenCalledTimes(1);
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toStrictEqual({
      Bucket: "public-files",
      Key: "logo/a.png",
      Body: body,
      ContentType: "image/png",
    });
  });

  it("deletes the key from its bucket", async () => {
    const { send, storage } = setup();

    await storage.delete("logo/a.png");

    const command = send.mock.calls[0]?.[0] as DeleteObjectCommand;
    expect(send).toHaveBeenCalledTimes(1);
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toStrictEqual({ Bucket: "public-files", Key: "logo/a.png" });
  });

  it("rejects when the storage refuses the file", async () => {
    const { send, storage } = setup();
    send.mockRejectedValueOnce(new Error("storage down"));

    await expect(storage.put("logo/a.png", Buffer.from("x"), "image/png")).rejects.toThrow("storage down");
  });
});
