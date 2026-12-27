import { toPagination, type Page } from "../../common/pagination.js";
import { publicFileUrlOrNull } from "../../common/storage/public-file-url.js";
import { RestaurantNotFoundError } from "../restaurants/restaurants.errors.js";
import type { MenuItemsRepository } from "./menu-items.repository.js";
import { MenuItemNotFoundError } from "./menu.errors.js";
import {
  toPublicMenuCategory,
  toPublicMenuItemDetail,
  toPublicMenuItemSearchResult,
  toPublicMenuItemSummary,
} from "./menu.mapper.js";
import type {
  MenuItemRow,
  OrderedMenuItem,
  PublicMenuItemDetailResponse,
  PublicMenuItemSearchResultResponse,
  PublicRestaurantMenuResponse,
} from "./menu.types.js";
import type { PublicMenuRepository } from "./public-menu.repository.js";
import type { SearchMenuItemsQuery } from "./public-menu.validation.js";

const firstImageByItem = (images: readonly { menuItemId: string; imageUrl: string }[]): Map<string, string> => {
  const first = new Map<string, string>();
  for (const image of images) if (!first.has(image.menuItemId)) first.set(image.menuItemId, image.imageUrl);
  return first;
};

export class PublicMenuService {
  private readonly publicMenuRepository: PublicMenuRepository;
  private readonly itemsRepository: Pick<MenuItemsRepository, "findImages" | "findOptionGroups" | "findOptionValues">;

  constructor(
    publicMenuRepository: PublicMenuRepository,
    itemsRepository: Pick<MenuItemsRepository, "findImages" | "findOptionGroups" | "findOptionValues">,
  ) {
    this.publicMenuRepository = publicMenuRepository;
    this.itemsRepository = itemsRepository;
  }

  async getRestaurantMenu(restaurantId: string): Promise<PublicRestaurantMenuResponse> {
    if (!(await this.publicMenuRepository.isRestaurantPublic(restaurantId))) throw new RestaurantNotFoundError();

    const categories = await this.publicMenuRepository.findActiveCategoriesByRestaurant(restaurantId);
    if (categories.length === 0) return { restaurantId, categories: [] };

    const items = await this.publicMenuRepository.findActiveItemsByRestaurant(restaurantId);
    const activeCategoryIds = new Set(categories.map((category) => category.id));
    const visibleItems = items.filter((item) => activeCategoryIds.has(item.categoryId));
    if (visibleItems.length === 0) return { restaurantId, categories: [] };

    const images = firstImageByItem(await this.itemsRepository.findImages(visibleItems.map((item) => item.id)));
    const itemsByCategory = new Map<string, MenuItemRow[]>();
    for (const item of visibleItems) {
      const list = itemsByCategory.get(item.categoryId);
      if (list) list.push(item);
      else itemsByCategory.set(item.categoryId, [item]);
    }

    const grouped = categories.flatMap((category) => {
      const categoryItems = itemsByCategory.get(category.id);
      if (!categoryItems || categoryItems.length === 0) return [];
      return [
        toPublicMenuCategory(
          category,
          categoryItems.map((item) => toPublicMenuItemSummary(item, category.name, images.get(item.id) ?? null)),
        ),
      ];
    });

    return { restaurantId, categories: grouped };
  }

  async searchMenuItems(query: SearchMenuItemsQuery): Promise<Page<PublicMenuItemSearchResultResponse>> {
    const { page, limit, ...filters } = query;
    const { rows, totalItems } = await this.publicMenuRepository.searchPublicItems(filters, { page, limit });
    const images =
      rows.length === 0
        ? new Map<string, string>()
        : firstImageByItem(await this.itemsRepository.findImages(rows.map((row) => row.id)));

    return {
      items: rows.map((row) => toPublicMenuItemSearchResult(row, images.get(row.id) ?? null)),
      pagination: toPagination({ page, limit }, totalItems),
    };
  }

  // Cart lines outlive the dish: a sold-out or hidden one is still described, and flagged.
  async describeItems(menuItemIds: readonly string[]): Promise<Map<string, OrderedMenuItem>> {
    const ids = [...new Set(menuItemIds)];
    const images = firstImageByItem(await this.itemsRepository.findImages(ids));
    const orderable = new Set(await this.publicMenuRepository.findOrderableItemIds(ids));

    return new Map(
      ids.map((id) => [id, { imageUrl: publicFileUrlOrNull(images.get(id) ?? null), isOrderable: orderable.has(id) }]),
    );
  }

  async getMenuItem(menuItemId: string): Promise<PublicMenuItemDetailResponse> {
    const item = await this.publicMenuRepository.findPublicItemById(menuItemId);
    if (!item) throw new MenuItemNotFoundError();

    const images = await this.itemsRepository.findImages([item.id]);
    const optionGroups = await this.itemsRepository.findOptionGroups(item.id);
    const optionValues = await this.itemsRepository.findOptionValues(optionGroups.map((group) => group.id));

    return toPublicMenuItemDetail(item, { images, optionGroups, optionValues });
  }
}
