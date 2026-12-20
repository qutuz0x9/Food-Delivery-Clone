import { parseUtcTimestamp } from "../../common/timestamps.js";
import type {
  MenuCategoryResponse,
  MenuCategoryRow,
  MenuItemDetailResponse,
  MenuItemExtras,
  MenuItemRow,
  MenuItemSummaryResponse,
} from "./menu.types.js";

const toIsoString = (timestamp: string): string => parseUtcTimestamp(timestamp).toISOString();

export const toMenuCategoryResponse = (category: MenuCategoryRow): MenuCategoryResponse => ({
  id: category.id,
  name: category.name,
  displayOrder: category.displayOrder,
  isActive: category.isActive,
  createdAt: toIsoString(category.createdAt),
});

export const toMenuItemSummary = (
  item: MenuItemRow,
  categoryName: string,
  imageUrl: string | null,
): MenuItemSummaryResponse => ({
  id: item.id,
  categoryId: item.categoryId,
  categoryName,
  name: item.name,
  basePrice: Number(item.basePrice),
  isAvailable: item.isAvailable,
  isActive: item.isActive,
  preparationTime: item.preparationTime,
  imageUrl,
});

export const toMenuItemDetail = (
  item: MenuItemRow,
  categoryName: string,
  { images, optionGroups, optionValues }: MenuItemExtras,
): MenuItemDetailResponse => ({
  id: item.id,
  categoryId: item.categoryId,
  categoryName,
  name: item.name,
  description: item.description,
  basePrice: Number(item.basePrice),
  isAvailable: item.isAvailable,
  isActive: item.isActive,
  preparationTime: item.preparationTime,
  images: images.map((image) => ({ id: image.id, imageUrl: image.imageUrl, displayOrder: image.displayOrder })),
  optionGroups: optionGroups.map((group) => ({
    id: group.id,
    name: group.name,
    minSelection: group.minSelection,
    maxSelection: group.maxSelection,
    isRequired: group.isRequired,
    values: optionValues
      .filter((value) => value.optionGroupId === group.id)
      .map((value) => ({
        id: value.id,
        name: value.name,
        priceAdjustment: Number(value.priceAdjustment),
        displayOrder: value.displayOrder,
      })),
  })),
  createdAt: toIsoString(item.createdAt),
  updatedAt: toIsoString(item.updatedAt),
});
