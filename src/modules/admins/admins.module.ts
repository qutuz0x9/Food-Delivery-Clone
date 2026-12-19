import type { Request } from "express";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService, refreshCookie } from "../auth/accounts.module.js";
import { AdminsRepository } from "./admins.repository.js";
import { AdminsService } from "./admins.service.js";
import { AdminProfileController } from "./controllers/admin.controller.js";
import { buildAdminRouter } from "./routes/admin.routes.js";

export const adminsService = new AdminsService(db, new AdminsRepository(db), accountsService);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const userIdOf = (req: Request): string => req.auth?.userId ?? "unauthenticated";

const updateProfileLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

// Each wrong guess costs a password hash, so the limit is low and per account.
const changePasswordLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 5, keyOf: userIdOf });

export const adminRouter = buildAdminRouter(
  new AdminProfileController(adminsService, accountsService, refreshCookie),
  updateProfileLimiter,
  changePasswordLimiter,
);
