import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";

export type MenuCategoryRow = Scalars<Models.public_MenuCategory>;

export interface NewMenuCategory {
  readonly name: string;
  readonly displayOrder?: number | null | undefined;
  readonly isActive?: boolean | undefined;
}

export interface MenuCategoryChanges {
  readonly name?: string;
  readonly displayOrder?: number | null;
  readonly isActive?: boolean;
}

export interface MenuCategoryResponse {
  readonly id: string;
  readonly name: string;
  readonly displayOrder: number | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}
