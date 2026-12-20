import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { MenuCategoryResponse, MenuCategoryRow } from "./menu.types.js";

export const toMenuCategoryResponse = (category: MenuCategoryRow): MenuCategoryResponse => ({
  id: category.id,
  name: category.name,
  displayOrder: category.displayOrder,
  isActive: category.isActive,
  createdAt: parseUtcTimestamp(category.createdAt).toISOString(),
});
