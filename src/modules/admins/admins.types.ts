import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";

export type AdminRow = Scalars<Models.public_Admin>;
type UserRow = Scalars<Models.identity_User>;

export type AdminUser = Pick<UserRow, "email" | "phoneNumber">;

export type AdminWithUserRow = AdminRow & { readonly user: AdminUser | null };

export interface AdminProfileResponse {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phoneNumber: string;
  readonly profileImageUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

export interface AdminProfileChanges {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly profileImageUrl?: string | null;
}
