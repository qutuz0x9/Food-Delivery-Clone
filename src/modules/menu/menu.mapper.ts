import { parseUtcTimestamp } from "../../common/timestamps.js";
import type {
  MenuCategoryResponse,
  MenuCategoryRow,
  MenuItemDetailResponse,
  MenuItemExtras,
  MenuItemOptionGroupResponse,
  MenuItemOptionGroupRow,
  MenuItemOptionValueResponse,
  MenuItemOptionValueRow,
  MenuItemRow,
  MenuItemSummaryResponse,
  PublicMenuCategoryResponse,
  PublicMenuItemDetailResponse,
  PublicMenuItemRow,
  PublicMenuItemSearchResultResponse,
  PublicMenuItemSummaryResponse,
} from "./menu.types.js";

const toIsoString = (timestamp: string): string => parseUtcTimestamp(timestamp).toISOString();

export const toMenuCategoryResponse = (category: MenuCategoryRow): MenuCategoryResponse => ({
  id: category.id,
  name: category.name,
  displayOrder: category.displayOrder,
  isActive: category.isActive,
  createdAt: toIsoString(category.createdAt),
});

export const toOptionValueResponse = (value: MenuItemOptionValueRow): MenuItemOptionValueResponse => ({
  id: value.id,
  name: value.name,
  priceAdjustment: Number(value.priceAdjustment),
  displayOrder: value.displayOrder,
});

export const toOptionGroupResponse = (
  group: MenuItemOptionGroupRow,
  values: readonly MenuItemOptionValueRow[],
): MenuItemOptionGroupResponse => ({
  id: group.id,
  name: group.name,
  minSelection: group.minSelection,
  maxSelection: group.maxSelection,
  isRequired: group.isRequired,
  values: values.filter((value) => value.optionGroupId === group.id).map((value) => toOptionValueResponse(value)),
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
  optionGroups: optionGroups.map((group) => toOptionGroupResponse(group, optionValues)),
  createdAt: toIsoString(item.createdAt),
  updatedAt: toIsoString(item.updatedAt),
});

export const toPublicMenuItemSummary = (
  item: MenuItemRow,
  categoryName: string,
  imageUrl: string | null,
): PublicMenuItemSummaryResponse => ({
  id: item.id,
  name: item.name,
  description: item.description,
  basePrice: Number(item.basePrice),
  isAvailable: item.isAvailable,
  preparationTime: item.preparationTime,
  imageUrl,
  categoryId: item.categoryId,
  categoryName,
});

export const toPublicMenuCategory = (
  category: MenuCategoryRow,
  items: readonly PublicMenuItemSummaryResponse[],
): PublicMenuCategoryResponse => ({
  id: category.id,
  name: category.name,
  displayOrder: category.displayOrder,
  items,
});

export const toPublicMenuItemSearchResult = (
  item: PublicMenuItemRow,
  imageUrl: string | null,
): PublicMenuItemSearchResultResponse => ({
  id: item.id,
  name: item.name,
  description: item.description,
  basePrice: Number(item.basePrice),
  isAvailable: item.isAvailable,
  preparationTime: item.preparationTime,
  imageUrl,
  categoryId: item.categoryId,
  categoryName: item.categoryName,
  restaurantId: item.restaurantId,
  restaurantName: item.restaurantName,
});

export const toPublicMenuItemDetail = (
  item: PublicMenuItemRow,
  { images, optionGroups, optionValues }: MenuItemExtras,
): PublicMenuItemDetailResponse => ({
  id: item.id,
  name: item.name,
  description: item.description,
  basePrice: Number(item.basePrice),
  isAvailable: item.isAvailable,
  preparationTime: item.preparationTime,
  categoryId: item.categoryId,
  categoryName: item.categoryName,
  restaurantId: item.restaurantId,
  restaurantName: item.restaurantName,
  images: images.map((image) => image.imageUrl),
  optionGroups: optionGroups.map((group) => toOptionGroupResponse(group, optionValues)),
});
