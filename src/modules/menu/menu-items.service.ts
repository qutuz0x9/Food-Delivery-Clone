import { toPagination, type Page } from "../../common/pagination.js";
import { deleteUnusedFile } from "../../common/storage/delete-unused-file.js";
import type { FileStorage } from "../../common/storage/file-storage.js";
import type { DbClient, TransactionRunner } from "../../prisma/db.js";
import type { RestaurantsService } from "../restaurants/index.js";
import type { MenuCategoriesRepository } from "./menu-categories.repository.js";
import type { MenuItemsRepository } from "./menu-items.repository.js";
import type {
  CreateMenuItemInput,
  ListMenuItemsQuery,
  MenuItemAvailabilityInput,
  UpdateMenuItemInput,
} from "./menu-items.validation.js";
import { MenuItemCategoryNotAvailableError, MenuItemNotFoundError } from "./menu.errors.js";
import { toMenuItemDetail, toMenuItemSummary } from "./menu.mapper.js";
import type {
  MenuItemAvailabilityResponse,
  MenuItemChanges,
  MenuItemDetailResponse,
  MenuItemSummaryResponse,
  MenuItemWithCategoryRow,
} from "./menu.types.js";

const toChanges = (input: UpdateMenuItemInput): MenuItemChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as MenuItemChanges;

const firstImageByItem = (images: readonly { menuItemId: string; imageUrl: string }[]): Map<string, string> => {
  const first = new Map<string, string>();
  for (const image of images) if (!first.has(image.menuItemId)) first.set(image.menuItemId, image.imageUrl);
  return first;
};

export class MenuItemsService {
  private readonly db: TransactionRunner;
  private readonly itemsRepository: MenuItemsRepository;
  private readonly categoriesRepository: MenuCategoriesRepository;
  private readonly restaurantsService: Pick<RestaurantsService, "requireIdByUserId">;
  private readonly publicFiles: FileStorage;

  constructor(
    db: TransactionRunner,
    itemsRepository: MenuItemsRepository,
    categoriesRepository: MenuCategoriesRepository,
    restaurantsService: Pick<RestaurantsService, "requireIdByUserId">,
    publicFiles: FileStorage,
  ) {
    this.db = db;
    this.itemsRepository = itemsRepository;
    this.categoriesRepository = categoriesRepository;
    this.restaurantsService = restaurantsService;
    this.publicFiles = publicFiles;
  }

  async list(userId: string, { page, limit, ...filters }: ListMenuItemsQuery): Promise<Page<MenuItemSummaryResponse>> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const { rows, totalItems } = await this.itemsRepository.findPageOwned(restaurantId, filters, { page, limit });
    const images = firstImageByItem(await this.itemsRepository.findImages(rows.map((row) => row.id)));
    return {
      items: rows.map((row) => toMenuItemSummary(row, row.category?.name ?? "", images.get(row.id) ?? null)),
      pagination: toPagination({ page, limit }, totalItems),
    };
  }

  async createOne(userId: string, input: CreateMenuItemInput): Promise<MenuItemDetailResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const categoryName = await this.activeCategoryName(restaurantId, input.categoryId);
    const item = await this.itemsRepository.create(restaurantId, input);
    return toMenuItemDetail(item, categoryName, { images: [], optionGroups: [], optionValues: [] });
  }

  async getOne(userId: string, itemId: string): Promise<MenuItemDetailResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    return this.detailOf(await this.itemsRepository.findOwned(restaurantId, itemId));
  }

  async updateOne(userId: string, itemId: string, input: UpdateMenuItemInput): Promise<MenuItemDetailResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    if (input.categoryId !== undefined) await this.activeCategoryName(restaurantId, input.categoryId);
    const updated = await this.itemsRepository.updateOwned(restaurantId, itemId, toChanges(input));
    if (!updated) throw new MenuItemNotFoundError();
    return this.detailOf(await this.itemsRepository.findOwned(restaurantId, itemId));
  }

  async deleteOne(userId: string, itemId: string): Promise<void> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const images = await this.db.transaction(async (tx) => {
      // The child deletes filter by item only, so ownership is proved first, in the same transaction.
      if (!(await this.itemsRepository.lockOwned(restaurantId, itemId, tx))) throw new MenuItemNotFoundError();
      const itemImages = await this.itemsRepository.findImages([itemId], tx);
      await this.itemsRepository.deleteWithChildren(restaurantId, itemId, tx);
      return itemImages;
    });
    // After the commit: a rollback would bring the rows back, but not the files.
    await Promise.all(images.map((image) => deleteUnusedFile(this.publicFiles, image.imageUrl)));
  }

  async setAvailability(
    userId: string,
    itemId: string,
    { isAvailable }: MenuItemAvailabilityInput,
  ): Promise<MenuItemAvailabilityResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const updated = await this.itemsRepository.updateOwned(restaurantId, itemId, { isAvailable });
    if (!updated) throw new MenuItemNotFoundError();
    return { itemId, isAvailable: updated.isAvailable };
  }

  private async activeCategoryName(restaurantId: string, categoryId: string): Promise<string> {
    const category = await this.categoriesRepository.findOwned(restaurantId, categoryId);
    if (!category?.isActive) throw new MenuItemCategoryNotAvailableError();
    return category.name;
  }

  private async detailOf(item: MenuItemWithCategoryRow | null, client?: DbClient): Promise<MenuItemDetailResponse> {
    if (!item) throw new MenuItemNotFoundError();
    const images = await this.itemsRepository.findImages([item.id], client);
    const optionGroups = await this.itemsRepository.findOptionGroups(item.id, client);
    const optionValues = await this.itemsRepository.findOptionValues(
      optionGroups.map((group) => group.id),
      client,
    );
    return toMenuItemDetail(item, item.category?.name ?? "", { images, optionGroups, optionValues });
  }
}
