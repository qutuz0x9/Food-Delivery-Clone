import type { Request } from "express";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService, refreshCookie } from "../auth/accounts.module.js";
import { auditService } from "../audit/index.js";
import { citiesService } from "../cities/index.js";
import { AdminDriversController } from "./controllers/admin.controller.js";
import { DriverProfileController } from "./controllers/driver.controller.js";
import { DriversRepository } from "./drivers.repository.js";
import { DriversService } from "./drivers.service.js";
import { buildAdminDriversRouter } from "./routes/admin.routes.js";
import { buildDriverRouter } from "./routes/driver.routes.js";

export const driversService = new DriversService(
  db,
  new DriversRepository(db),
  citiesService,
  accountsService,
  auditService,
);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const userIdOf = (req: Request): string => req.auth?.userId ?? "unauthenticated";

const updateProfileLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

// Each wrong guess costs a password hash, so the limit is low and per account.
const changePasswordLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 5, keyOf: userIdOf });

export const driversRouter = buildDriverRouter(
  new DriverProfileController(driversService, accountsService, refreshCookie),
  updateProfileLimiter,
  changePasswordLimiter,
);

export const adminDriversRouter = buildAdminDriversRouter(new AdminDriversController(driversService));
