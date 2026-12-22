import { describe, expect, it, vi } from "vitest";
import { deleteUnusedFile } from "../delete-unused-file.js";

const setup = () => ({
  put: vi.fn(async (): Promise<void> => undefined),
  delete: vi.fn(async (_key: string): Promise<void> => undefined),
});

describe("deleteUnusedFile", () => {
  it("deletes the file with that key", async () => {
    const storage = setup();

    await deleteUnusedFile(storage, "menu-items/1/a.png");

    expect(storage.delete).toHaveBeenCalledExactlyOnceWith("menu-items/1/a.png");
  });

  it("deletes nothing for a full URL outside our storage", async () => {
    const storage = setup();

    await deleteUnusedFile(storage, "https://images.example.com/a.png");

    expect(storage.delete).not.toHaveBeenCalled();
  });

  it("resolves when the storage refuses the delete", async () => {
    const storage = setup();
    storage.delete.mockRejectedValueOnce(new Error("storage down"));

    await expect(deleteUnusedFile(storage, "a.png")).resolves.toBeUndefined();
  });
});
