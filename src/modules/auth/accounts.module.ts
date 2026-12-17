import { PasswordHasher } from "../../common/password-hasher.js";
import { env } from "../../config/env.js";
import { db } from "../../prisma/db.js";
import { AccountsService } from "./accounts.service.js";
import { AuthRepository } from "./auth.repository.js";
import type { RefreshCookieConfig } from "./refresh-cookie.js";

// Kept apart from auth.module.ts, which imports customers: going through it from customers would be circular.
export const accountsService = new AccountsService(db, new AuthRepository(db), new PasswordHasher());

export const refreshCookie: RefreshCookieConfig = {
  secure: env.NODE_ENV === "production",
  path: "/api/v1/auth",
};

// Restaurant auth lives under /restaurants/auth, so the browser would never send a cookie scoped to /api/v1/auth.
export const restaurantRefreshCookie: RefreshCookieConfig = {
  secure: env.NODE_ENV === "production",
  path: "/api/v1/restaurants/auth",
};
