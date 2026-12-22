import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "../../../common/errors/http-errors.js";
import type { UploadedImage } from "../../../middlewares/upload-image.js";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import { MenuItemImagesService } from "../menu-item-images.service.js";
import type { MenuItemsRepository } from "../menu-items.repository.js";
import { MenuItemImageLimitReachedError, MenuItemImageNotFoundError, MenuItemNotFoundError } from "../menu.errors.js";
import type { MenuItemImageRow, MenuItemWithCategoryRow } from "../menu.types.js";

const image: UploadedImage = { body: Buffer.from("image bytes"), contentType: "image/jpeg", extension: "jpg" };

const imageRows = (...displayOrders: (number | null)[]): MenuItemImageRow[] =>
  displayOrders.map((displayOrder, index) => ({
    id: `img-${index}`,
    menuItemId: "item-1",
    imageUrl: `menu-items/item-1/${index}.png`,
    displayOrder,
  })) as unknown as MenuItemImageRow[];

const setup = (existing: MenuItemImageRow[] = []) => {
  const tx = { label: "tx" } as unknown as Tx;
  const db = { transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)) };
  const items = {
    findOwned: vi.fn(
      async (_restaurantId: string, _itemId: string): Promise<MenuItemWithCategoryRow | null> =>
        ({ id: "item-1" }) as unknown as MenuItemWithCategoryRow,
    ),
    lockOwned: vi.fn(async (_restaurantId: string, _itemId: string, _tx: Tx): Promise<boolean> => true),
    findImages: vi.fn(async (_itemIds: readonly string[], _client?: DbClient): Promise<MenuItemImageRow[]> => existing),
    createImage: vi.fn(
      async (itemId: string, imageUrl: string, displayOrder: number, _client?: DbClient): Promise<MenuItemImageRow> =>
        ({ id: "img-new", menuItemId: itemId, imageUrl, displayOrder }) as unknown as MenuItemImageRow,
    ),
    deleteImage: vi.fn(
      async (_itemId: string, _imageId: string): Promise<string | null> => "menu-items/item-1/old.png",
    ),
  };
  const restaurantsService = { requireIdByUserId: vi.fn(async (_userId: string): Promise<string> => "restaurant-1") };
  const files = {
    put: vi.fn(async (_key: string, _body: Buffer, _contentType: string): Promise<void> => undefined),
    delete: vi.fn(async (_key: string): Promise<void> => undefined),
  };
  const service = new MenuItemImagesService(
    db as unknown as TransactionRunner,
    items as unknown as MenuItemsRepository,
    restaurantsService,
    files,
  );
  return { service, tx, db, items, restaurantsService, files };
};

describe("MenuItemImagesService", () => {
  describe("addImage", () => {
    it("stores the file, then saves its key under the item's lock, and answers the full URL", async () => {
      const { service, tx, items, files } = setup();

      const result = await service.addImage("user-1", "item-1", image, 3);

      const key = files.put.mock.calls[0]?.[0] ?? "";
      expect(key).toMatch(/^menu-items\/item-1\/[0-9a-f-]{36}\.jpg$/);
      expect(files.put).toHaveBeenCalledExactlyOnceWith(key, image.body, "image/jpeg");
      expect(items.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1");
      expect(items.lockOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1", tx);
      expect(items.findImages).toHaveBeenCalledExactlyOnceWith(["item-1"], tx);
      expect(items.createImage).toHaveBeenCalledExactlyOnceWith("item-1", key, 3, tx);
      expect(result).toStrictEqual({ id: "img-new", imageUrl: expect.stringMatching(/^https?:\/\//), displayOrder: 3 });
      expect(result.imageUrl.endsWith(`/${key}`)).toBe(true);
      expect(files.delete).not.toHaveBeenCalled();
    });

    it("stores before the transaction, and locks before it counts", async () => {
      const { service, db, items, files } = setup();
      const steps: string[] = [];
      files.put.mockImplementation(async () => void steps.push("store"));
      db.transaction.mockImplementation(async (callback) => {
        steps.push("begin");
        return callback({} as Tx);
      });
      items.lockOwned.mockImplementation(async () => {
        steps.push("lock");
        return true;
      });
      items.findImages.mockImplementation(async () => {
        steps.push("count");
        return [];
      });

      await service.addImage("user-1", "item-1", image);

      expect(steps).toStrictEqual(["store", "begin", "lock", "count"]);
    });

    it.each([
      ["0 for the first image", [], 0],
      ["one after the highest order", [0, 7, 2], 8],
      ["after an image with no order", [null], 1],
    ])("uses %s when displayOrder isn't sent", async (_name, orders, expected) => {
      const { service, items } = setup(imageRows(...orders));

      await service.addImage("user-1", "item-1", image);

      expect(items.createImage.mock.calls[0]?.[2]).toBe(expected);
    });

    it("keeps a sent displayOrder of 0 when the item already has images", async () => {
      const { service, items } = setup(imageRows(0, 1));

      await service.addImage("user-1", "item-1", image, 0);

      expect(items.createImage.mock.calls[0]?.[2]).toBe(0);
    });

    it("accepts the 10th image", async () => {
      const { service, items } = setup(imageRows(0, 1, 2, 3, 4, 5, 6, 7, 8));

      await service.addImage("user-1", "item-1", image);

      expect(items.createImage).toHaveBeenCalledTimes(1);
    });

    it("throws MenuItemImageLimitReachedError for the 11th, saves no row and deletes the new file", async () => {
      const { service, items, files } = setup(imageRows(0, 1, 2, 3, 4, 5, 6, 7, 8, 9));

      await expect(service.addImage("user-1", "item-1", image)).rejects.toThrow(MenuItemImageLimitReachedError);

      expect(items.createImage).not.toHaveBeenCalled();
      expect(files.delete).toHaveBeenCalledExactlyOnceWith(files.put.mock.calls[0]?.[0]);
    });

    it("throws MenuItemNotFoundError for another restaurant's item and stores nothing", async () => {
      const { service, items, files } = setup();
      items.findOwned.mockResolvedValueOnce(null);

      await expect(service.addImage("user-1", "item-9", image)).rejects.toThrow(MenuItemNotFoundError);

      expect(files.put).not.toHaveBeenCalled();
    });

    it("throws MenuItemNotFoundError and deletes the new file when the item is deleted during the upload", async () => {
      const { service, items, files } = setup();
      items.lockOwned.mockResolvedValueOnce(false);

      await expect(service.addImage("user-1", "item-1", image)).rejects.toThrow(MenuItemNotFoundError);

      expect(items.createImage).not.toHaveBeenCalled();
      expect(files.delete).toHaveBeenCalledExactlyOnceWith(files.put.mock.calls[0]?.[0]);
    });

    it("never starts the transaction when storing the file fails", async () => {
      const { service, db, files } = setup();
      files.put.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.addImage("user-1", "item-1", image)).rejects.toThrow("storage down");

      expect(db.transaction).not.toHaveBeenCalled();
    });

    it("lets the restaurant's 404 through and stores nothing", async () => {
      const { service, restaurantsService, files } = setup();
      restaurantsService.requireIdByUserId.mockRejectedValueOnce(new NotFoundError("No profile", "RESTAURANT_NOT_FOUND"));

      await expect(service.addImage("user-1", "item-1", image)).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });

      expect(files.put).not.toHaveBeenCalled();
    });
  });

  describe("removeImage", () => {
    it("deletes the row of this item, then its file", async () => {
      const { service, items, files } = setup();

      await service.removeImage("user-1", "item-1", "img-1");

      expect(items.findOwned).toHaveBeenCalledExactlyOnceWith("restaurant-1", "item-1");
      expect(items.deleteImage).toHaveBeenCalledExactlyOnceWith("item-1", "img-1");
      expect(files.delete).toHaveBeenCalledExactlyOnceWith("menu-items/item-1/old.png");
    });

    it("throws MenuItemNotFoundError for another restaurant's item and deletes nothing", async () => {
      const { service, items, files } = setup();
      items.findOwned.mockResolvedValueOnce(null);

      await expect(service.removeImage("user-1", "item-9", "img-1")).rejects.toThrow(MenuItemNotFoundError);

      expect(items.deleteImage).not.toHaveBeenCalled();
      expect(files.delete).not.toHaveBeenCalled();
    });

    it("throws MenuItemImageNotFoundError when the item has no such image, and deletes no file", async () => {
      const { service, items, files } = setup();
      items.deleteImage.mockResolvedValueOnce(null);

      await expect(service.removeImage("user-1", "item-1", "img-9")).rejects.toThrow(MenuItemImageNotFoundError);

      expect(files.delete).not.toHaveBeenCalled();
    });

    it("resolves when the row is gone but the file can't be deleted", async () => {
      const { service, files } = setup();
      files.delete.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.removeImage("user-1", "item-1", "img-1")).resolves.toBeUndefined();
    });
  });
});
