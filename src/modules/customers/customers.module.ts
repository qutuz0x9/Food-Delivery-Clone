import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService } from "../auth/accounts.module.js";
import { CustomerProfileController } from "./controllers/customer.controller.js";
import { CustomersRepository } from "./customers.repository.js";
import { CustomersService } from "./customers.service.js";
import { buildCustomerRouter } from "./routes/customer.routes.js";

export const customersService = new CustomersService(db, new CustomersRepository(db), accountsService);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const updateProfileLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyOf: (req) => req.auth?.userId ?? "unauthenticated",
});

export const customersRouter = buildCustomerRouter(
  new CustomerProfileController(customersService),
  updateProfileLimiter,
);
