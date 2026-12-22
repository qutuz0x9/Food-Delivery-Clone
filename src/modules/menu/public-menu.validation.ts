import { z } from "zod";
import { paginationQuerySchema } from "../../common/pagination.js";

// menu_items.base_price is Numeric(10, 2).
const MAX_PRICE = 99_999_999.99;

// Reject blank query strings so Number("") doesn't silently turn into 0.
const queryPrice = (label: string) =>
  z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
      z.coerce.number(`${label} must be a number`),
    )
    .pipe(
      z
        .number(`${label} must be a number`)
        .min(0, `${label} can't be negative`)
        .max(MAX_PRICE, `${label} must be at most ${MAX_PRICE}`),
    );

export const publicRestaurantMenuParamsSchema = z.object({
  restaurantId: z.uuid("Restaurant id must be a valid UUID"),
});
export type PublicRestaurantMenuParams = z.infer<typeof publicRestaurantMenuParamsSchema>;

export const publicMenuItemParamsSchema = z.object({
  menuItemId: z.uuid("Menu item id must be a valid UUID"),
});
export type PublicMenuItemParams = z.infer<typeof publicMenuItemParamsSchema>;

export const searchMenuItemsQuerySchema = paginationQuerySchema
  .extend({
    search: z
      .string("Search must be text")
      .trim()
      .min(1, "Search can't be empty")
      .max(150, "Search must be at most 150 characters")
      .optional(),
    restaurantId: z.uuid("Restaurant id must be a valid UUID").optional(),
    categoryId: z.uuid("Category id must be a valid UUID").optional(),
    minPrice: queryPrice("Minimum price").optional(),
    maxPrice: queryPrice("Maximum price").optional(),
  })
  .refine(
    (query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice,
    { error: "Maximum price can't be less than minimum price", path: ["maxPrice"] },
  );
export type SearchMenuItemsQuery = z.infer<typeof searchMenuItemsQuerySchema>;
