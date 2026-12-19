import { Router } from "express";
import { PasswordHasher } from "../../common/password-hasher.js";
import { env } from "../../config/env.js";
import { createAuthenticate } from "../../middlewares/authenticate.js";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { refreshCookie, restaurantRefreshCookie } from "./accounts.module.js";
import { adminsService } from "../admins/index.js";
import { customersService } from "../customers/index.js";
import { driversService } from "../drivers/index.js";
import { restaurantsService } from "../restaurants/index.js";
import { AuthRepository } from "./auth.repository.js";
import { AuthService } from "./auth.service.js";
import { AdminAuthController } from "./controllers/admin.controller.js";
import { CustomerAuthController } from "./controllers/customer.controller.js";
import { DriverAuthController } from "./controllers/driver.controller.js";
import { RestaurantAuthController } from "./controllers/restaurant.controller.js";
import { buildAdminAuthRouter } from "./routes/admin.routes.js";
import { buildCustomerAuthRouter } from "./routes/customer.routes.js";
import { buildDriverAuthRouter } from "./routes/driver.routes.js";
import { buildRestaurantAuthRouter } from "./routes/restaurant.routes.js";
import { TokenService, type TokenConfig } from "./token.service.js";

const tokenConfig: TokenConfig = {
  accessSecret: env.JWT_ACCESS_SECRET,
  accessTtlSeconds: env.JWT_ACCESS_TTL_SECONDS,
  refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
};
const tokenService = new TokenService(tokenConfig);

const authService = new AuthService(
  db,
  new AuthRepository(db),
  customersService,
  driversService,
  restaurantsService,
  adminsService,
  new PasswordHasher(),
  tokenService,
);

// The Middleware Itself and We will use it in #9 Issues for the GET /customer/me
export const authenticate = createAuthenticate(authService);

const customerController = new CustomerAuthController(authService, refreshCookie);
const driverController = new DriverAuthController(authService, refreshCookie);

// One limiter for every login route, so switching routes doesn't give an attacker more attempts.
const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10 });

export const authRouter = Router();
authRouter.use(buildCustomerAuthRouter(customerController, loginLimiter));
// Each 409 names the taken national id, licence or plate and rolls everything back, so unlimited tries could probe them.
const driverRegisterLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, limit: 5 });
authRouter.use(buildDriverAuthRouter(driverController, loginLimiter, driverRegisterLimiter));
authRouter.use(buildAdminAuthRouter(new AdminAuthController(authService, refreshCookie), loginLimiter));

// Each 409 says which email or phone is taken, so unlimited tries could probe them.
const restaurantRegisterLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, limit: 5 });
export const restaurantAuthRouter = buildRestaurantAuthRouter(
  new RestaurantAuthController(authService, restaurantRefreshCookie),
  loginLimiter,
  restaurantRegisterLimiter,
);
