import type { Request } from "express";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService, refreshCookie } from "../auth/accounts.module.js";
import { citiesService } from "../cities/index.js";
import { CustomerProfileController } from "./controllers/customer.controller.js";
import { DeliveryAddressController } from "./controllers/delivery-address.controller.js";
import { CustomersRepository } from "./customers.repository.js";
import { CustomersService } from "./customers.service.js";
import { DeliveryAddressesRepository } from "./delivery-addresses.repository.js";
import { DeliveryAddressesService } from "./delivery-addresses.service.js";
import { buildCustomerRouter } from "./routes/customer.routes.js";

const customersRepository = new CustomersRepository(db);

export const customersService = new CustomersService(db, customersRepository, accountsService);

const deliveryAddressesService = new DeliveryAddressesService(
  db,
  new DeliveryAddressesRepository(db),
  customersRepository,
  citiesService,
);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const userIdOf = (req: Request): string => req.auth?.userId ?? "unauthenticated";

const updateProfileLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

// Both routes wait for the same customer row lock, and each waiting request holds a database connection.
const writeAddressLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 30, keyOf: userIdOf });

// Each wrong guess costs a password hash, so the limit is low and per account.
const changePasswordLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 5, keyOf: userIdOf });

export const customersRouter = buildCustomerRouter(
  new CustomerProfileController(customersService, accountsService, refreshCookie),
  updateProfileLimiter,
  new DeliveryAddressController(deliveryAddressesService),
  writeAddressLimiter,
  changePasswordLimiter,
);
