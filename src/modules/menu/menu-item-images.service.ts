import { randomUUID } from "node:crypto";
import { deleteUnusedFile } from "../../common/storage/delete-unused-file.js";
import type { FileStorage } from "../../common/storage/file-storage.js";
import type { UploadedImage } from "../../middlewares/upload-image.js";
import type { TransactionRunner } from "../../prisma/db.js";
import type { RestaurantsService } from "../restaurants/index.js";
import type { MenuItemsRepository } from "./menu-items.repository.js";
import {
  MAX_IMAGES_PER_ITEM,
  MenuItemImageLimitReachedError,
  MenuItemImageNotFoundError,
  MenuItemNotFoundError,
} from "./menu.errors.js";
import { toMenuItemImageResponse } from "./menu.mapper.js";
import type { MenuItemImageResponse, MenuItemImageRow } from "./menu.types.js";

const orderAfter = (images: readonly MenuItemImageRow[]): number =>
  Math.max(-1, ...images.map((image) => image.displayOrder ?? 0)) + 1;

export class MenuItemImagesService {
  private readonly db: TransactionRunner;
  private readonly itemsRepository: MenuItemsRepository;
  private readonly restaurantsService: Pick<RestaurantsService, "requireIdByUserId">;
  private readonly publicFiles: FileStorage;

  constructor(
    db: TransactionRunner,
    itemsRepository: MenuItemsRepository,
    restaurantsService: Pick<RestaurantsService, "requireIdByUserId">,
    publicFiles: FileStorage,
  ) {
    this.db = db;
    this.itemsRepository = itemsRepository;
    this.restaurantsService = restaurantsService;
    this.publicFiles = publicFiles;
  }

  async addImage(
    userId: string,
    itemId: string,
    image: UploadedImage,
    displayOrder?: number,
  ): Promise<MenuItemImageResponse> {
    const restaurantId = await this.requireOwnItem(userId, itemId);
    const key = `menu-items/${itemId}/${randomUUID()}.${image.extension}`;
    await this.publicFiles.put(key, image.body, image.contentType);
    try {
      return toMenuItemImageResponse(await this.saveImage(restaurantId, itemId, key, displayOrder));
    } catch (error) {
      await deleteUnusedFile(this.publicFiles, key);
      throw error;
    }
  }

  async removeImage(userId: string, itemId: string, imageId: string): Promise<void> {
    await this.requireOwnItem(userId, itemId);
    const key = await this.itemsRepository.deleteImage(itemId, imageId);
    if (key === null) throw new MenuItemImageNotFoundError();
    await deleteUnusedFile(this.publicFiles, key);
  }

  private async requireOwnItem(userId: string, itemId: string): Promise<string> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    if (!(await this.itemsRepository.findOwned(restaurantId, itemId))) throw new MenuItemNotFoundError();
    return restaurantId;
  }

  private async saveImage(
    restaurantId: string,
    itemId: string,
    key: string,
    displayOrder: number | undefined,
  ): Promise<MenuItemImageRow> {
    return this.db.transaction(async (tx) => {
      if (!(await this.itemsRepository.lockOwned(restaurantId, itemId, tx))) throw new MenuItemNotFoundError();
      const images = await this.itemsRepository.findImages([itemId], tx);
      if (images.length >= MAX_IMAGES_PER_ITEM) throw new MenuItemImageLimitReachedError();
      return this.itemsRepository.createImage(itemId, key, displayOrder ?? orderAfter(images), tx);
    });
  }
}
