import type { PublicMenuItemDetailResponse } from "../menu/index.js";
import { CartOptionsError, MenuItemUnavailableError } from "./cart.errors.js";
import type { CartLineOptionRow, CartLineRow, ChosenOption, NewCartLine } from "./cart.types.js";

export const toCents = (amount: number | string): number => Math.round(Number(amount) * 100);

// Money is written as exact text, never as a float.
export const fromCents = (cents: number): string => (cents / 100).toFixed(2);

export const unitPriceInCents = (
  item: Pick<PublicMenuItemDetailResponse, "basePrice" | "optionGroups">,
  chosen: readonly ChosenOption[],
): number => {
  let cents = toCents(item.basePrice);
  const chosenPerGroup = new Map<string, number>();

  for (const { optionGroupId, optionValueId } of chosen) {
    const value = item.optionGroups
      .find((group) => group.id === optionGroupId)
      ?.values.find((candidate) => candidate.id === optionValueId);
    if (!value) throw new CartOptionsError("An option does not belong to this menu item");

    cents += toCents(value.priceAdjustment);
    chosenPerGroup.set(optionGroupId, (chosenPerGroup.get(optionGroupId) ?? 0) + 1);
  }

  // Loops over the dish's groups, not the request: a required group the client left out is only visible here.
  for (const group of item.optionGroups) {
    const count = chosenPerGroup.get(group.id) ?? 0;
    if (count < group.minSelection || count > group.maxSelection) {
      throw new CartOptionsError(
        `Choose between ${group.minSelection} and ${group.maxSelection} options for ${group.name}`,
      );
    }
  }

  // Negative adjustments can add up to more than the base price.
  if (cents < 0) throw new MenuItemUnavailableError();
  return cents;
};

export const findIdenticalLine = <Line extends Pick<CartLineRow, "id" | "menuItemId" | "specialInstructions">>(
  lines: readonly Line[],
  lineOptions: readonly Pick<CartLineOptionRow, "shoppingCartItemId" | "optionValueId">[],
  wanted: Pick<NewCartLine, "menuItemId" | "specialInstructions" | "options">,
): Line | undefined => {
  const wantedValues = new Set(wanted.options.map((option) => option.optionValueId));

  return lines.find((line) => {
    if (line.menuItemId !== wanted.menuItemId) return false;
    if (line.specialInstructions !== wanted.specialInstructions) return false;
    const values = lineOptions.filter((option) => option.shoppingCartItemId === line.id);
    return values.length === wantedValues.size && values.every((option) => wantedValues.has(option.optionValueId));
  });
};
