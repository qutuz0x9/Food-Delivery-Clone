import { describe, expect, it, vi } from "vitest";
import type { UploadedImage } from "../../../middlewares/upload-image.js";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import { DriverPictureService } from "../driver-picture.service.js";
import { DriverNotFoundError } from "../drivers.errors.js";
import type { DriversRepository } from "../drivers.repository.js";
import type { DriverWithRelationsRow } from "../drivers.types.js";

const OLD_PICTURE = "drivers/driver-1/picture/old.png";
const image: UploadedImage = { body: Buffer.from("image bytes"), contentType: "image/jpeg", extension: "jpg" };

const setup = () => {
  const steps: string[] = [];
  const tx = { label: "tx" } as unknown as Tx;
  const db = {
    transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => {
      steps.push("begin");
      const result = await callback(tx);
      steps.push("commit");
      return result;
    }),
  };
  const drivers = {
    findByUserId: vi.fn(
      async (_userId: string): Promise<DriverWithRelationsRow | null> =>
        ({ id: "driver-1" }) as unknown as DriverWithRelationsRow,
    ),
    lockById: vi.fn(async (_driverId: string, _tx: Tx): Promise<void> => void steps.push("lock")),
    findProfileImage: vi.fn(async (_driverId: string, _client?: DbClient): Promise<string | null> => {
      steps.push("read old key");
      return OLD_PICTURE;
    }),
    updateProfileImage: vi.fn(
      async (_driverId: string, _key: string, _client?: DbClient): Promise<void> => void steps.push("save new key"),
    ),
  };
  const files = {
    put: vi.fn(async (_key: string, _body: Buffer, _type: string): Promise<void> => void steps.push("store new file")),
    delete: vi.fn(async (_key: string): Promise<void> => void steps.push("delete old file")),
  };
  const service = new DriverPictureService(
    db as unknown as TransactionRunner,
    drivers as unknown as DriversRepository,
    files,
  );
  return { service, steps, tx, db, drivers, files };
};

describe("DriverPictureService", () => {
  it("stores the new file, saves its key under the lock, then deletes the old file, and answers the full URL", async () => {
    const { service, steps, tx, drivers, files } = setup();

    const url = await service.replace("user-1", image);

    const key = files.put.mock.calls[0]?.[0] ?? "";
    expect(steps).toStrictEqual([
      "store new file", "begin", "lock", "read old key", "save new key", "commit", "delete old file",
    ]);
    expect(key).toMatch(/^drivers\/driver-1\/picture\/[0-9a-f-]{36}\.jpg$/);
    expect(files.put).toHaveBeenCalledExactlyOnceWith(key, image.body, "image/jpeg");
    expect(drivers.lockById).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
    expect(drivers.findProfileImage).toHaveBeenCalledExactlyOnceWith("driver-1", tx);
    expect(drivers.updateProfileImage).toHaveBeenCalledExactlyOnceWith("driver-1", key, tx);
    expect(files.delete).toHaveBeenCalledExactlyOnceWith(OLD_PICTURE);
    expect(url).toMatch(/^https?:\/\//);
    expect(url.endsWith(`/${key}`)).toBe(true);
  });

  it("deletes nothing for the first picture", async () => {
    const { service, drivers, files } = setup();
    drivers.findProfileImage.mockResolvedValueOnce(null);

    await service.replace("user-1", image);

    expect(files.delete).not.toHaveBeenCalled();
  });

  it("deletes the new file and keeps the old one when saving the key fails", async () => {
    const { service, drivers, files } = setup();
    drivers.updateProfileImage.mockRejectedValueOnce(new Error("database down"));

    await expect(service.replace("user-1", image)).rejects.toThrow("database down");

    expect(files.delete).toHaveBeenCalledExactlyOnceWith(files.put.mock.calls[0]?.[0]);
  });

  it("throws DriverNotFoundError and stores nothing when the caller has no driver profile", async () => {
    const { service, drivers, files } = setup();
    drivers.findByUserId.mockResolvedValueOnce(null);

    await expect(service.replace("user-1", image)).rejects.toThrow(DriverNotFoundError);

    expect(files.put).not.toHaveBeenCalled();
  });
});
