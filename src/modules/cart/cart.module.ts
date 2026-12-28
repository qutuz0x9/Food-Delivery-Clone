import type { Request } from "express";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { customersService } from "../customers/index.js";
import { publicMenuService } from "../menu/index.js";
import { CartController } from "./cart.controller.js";
import { CartRepository } from "./cart.repository.js";
import { buildCartRouter } from "./cart.routes.js";
import { CartService } from "./cart.service.js";

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
// Every cart write waits for the same customer row lock, and each waiting request holds a database connection.
const perCustomerLimiter = (limit: number) =>
  createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit,
    keyOf: (req: Request): string => req.auth?.userId ?? "unauthenticated",
  });

export const cartRouter = buildCartRouter(
  new CartController(new CartService(db, new CartRepository(db), customersService, publicMenuService)),
  perCustomerLimiter(60),
  perCustomerLimiter(120),
);
