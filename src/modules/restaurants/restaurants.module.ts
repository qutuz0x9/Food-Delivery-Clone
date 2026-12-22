import type { Request } from "express";
import { publicFileStorage } from "../../common/storage/public-file-storage.js";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService, restaurantRefreshCookie } from "../auth/accounts.module.js";
import { auditService } from "../audit/index.js";
import { citiesService } from "../cities/index.js";
import { AdminRestaurantsController } from "./controllers/admin.controller.js";
import { RestaurantBranchController } from "./controllers/branch.controller.js";
import { RestaurantCuisineController } from "./controllers/cuisine.controller.js";
import { BranchOperatingHoursController } from "./controllers/operating-hours.controller.js";
import { RestaurantProfileController } from "./controllers/restaurant.controller.js";
import { PublicRestaurantsController } from "./controllers/public.controller.js";
import { RestaurantBranchesRepository } from "./restaurant-branches.repository.js";
import { RestaurantBranchesService } from "./restaurant-branches.service.js";
import { RestaurantCuisinesRepository } from "./restaurant-cuisines.repository.js";
import { RestaurantCuisinesService } from "./restaurant-cuisines.service.js";
import { RestaurantOperatingHoursRepository } from "./restaurant-operating-hours.repository.js";
import { RestaurantOperatingHoursService } from "./restaurant-operating-hours.service.js";
import { RestaurantsRepository } from "./restaurants.repository.js";
import { RestaurantsService } from "./restaurants.service.js";
import { buildAdminRestaurantsRouter } from "./routes/admin.routes.js";
import { buildRestaurantBranchesRouter } from "./routes/branch.routes.js";
import { buildRestaurantCuisinesRouter } from "./routes/cuisine.routes.js";
import { buildBranchOperatingHoursRouter } from "./routes/operating-hours.routes.js";
import { buildCuisinesRouter, buildPublicRestaurantsRouter } from "./routes/public.routes.js";
import { buildRestaurantRouter } from "./routes/restaurant.routes.js";

const restaurantsRepository = new RestaurantsRepository(db);
const branchesRepository = new RestaurantBranchesRepository(db);

export const restaurantsService = new RestaurantsService(
  db,
  restaurantsRepository,
  citiesService,
  accountsService,
  auditService,
  publicFileStorage,
);

const publicRestaurantsController = new PublicRestaurantsController(restaurantsService);

export const cuisinesRouter = buildCuisinesRouter(publicRestaurantsController);
export const publicRestaurantsRouter = buildPublicRestaurantsRouter(publicRestaurantsController);

// Runs after authenticate (mounted in routes.ts), so every request has req.auth.
const userIdOf = (req: Request): string => req.auth?.userId ?? "unauthenticated";

const updateProfileLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

// Each wrong guess costs a password hash, so the limit is low and per account.
const changePasswordLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 5, keyOf: userIdOf });

// Each upload holds a whole file in memory.
const uploadLogoLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

export const restaurantRouter = buildRestaurantRouter(
  new RestaurantProfileController(restaurantsService, accountsService, restaurantRefreshCookie),
  updateProfileLimiter,
  changePasswordLimiter,
  uploadLogoLimiter,
);

export const adminRestaurantsRouter = buildAdminRestaurantsRouter(new AdminRestaurantsController(restaurantsService));

export const restaurantBranchesRouter = buildRestaurantBranchesRouter(
  new RestaurantBranchController(
    new RestaurantBranchesService(branchesRepository, restaurantsRepository, citiesService),
  ),
);

export const branchOperatingHoursRouter = buildBranchOperatingHoursRouter(
  new BranchOperatingHoursController(
    new RestaurantOperatingHoursService(
      db,
      new RestaurantOperatingHoursRepository(db),
      branchesRepository,
      restaurantsRepository,
    ),
  ),
);

export const restaurantCuisinesRouter = buildRestaurantCuisinesRouter(
  new RestaurantCuisineController(
    new RestaurantCuisinesService(new RestaurantCuisinesRepository(db), restaurantsRepository),
  ),
);
