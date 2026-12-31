import { Router } from "express";
import { requireRole } from "./middlewares/require-role.js";
import { adminRouter } from "./modules/admins/admins.module.js";
import { authRouter, restaurantAuthRouter } from "./modules/auth/auth.module.js";
import { authenticate, ROLE_NAMES } from "./modules/auth/index.js";
import { cartRouter } from "./modules/cart/cart.module.js";
import { adminCitiesRouter, citiesRouter } from "./modules/cities/cities.module.js";
import { customersRouter } from "./modules/customers/customers.module.js";
import {
  menuCategoriesRouter,
  menuItemImagesRouter,
  menuItemsRouter,
  menuOptionsRouter,
  publicMenuItemsRouter,
  publicRestaurantMenuRouter,
} from "./modules/menu/menu.module.js";
import {
  adminDriversRouter,
  driverAvailabilityRouter,
  driverFilesRouter,
  driversRouter,
  driverVehiclesRouter,
} from "./modules/drivers/drivers.module.js";
import { paymentMethodsRouter } from "./modules/payments/payments.module.js";
import {
  adminRestaurantsRouter,
  branchOperatingHoursRouter,
  cuisinesRouter,
  publicRestaurantsRouter,
  restaurantBranchesRouter,
  restaurantCuisinesRouter,
  restaurantRouter,
} from "./modules/restaurants/restaurants.module.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
// Before any /restaurants/:restaurantId route, so "auth" and "me" are never read as an id.
apiRouter.use("/restaurants/auth", restaurantAuthRouter);
apiRouter.use(
  "/restaurants/me/branches/:branchId/operating-hours",
  authenticate,
  requireRole(ROLE_NAMES.restaurant),
  branchOperatingHoursRouter,
);
apiRouter.use("/restaurants/me/branches", authenticate, requireRole(ROLE_NAMES.restaurant), restaurantBranchesRouter);
apiRouter.use(
  "/restaurants/me/menu-items/:itemId/options",
  authenticate,
  requireRole(ROLE_NAMES.restaurant),
  menuOptionsRouter,
);
apiRouter.use(
  "/restaurants/me/menu-items/:itemId/images",
  authenticate,
  requireRole(ROLE_NAMES.restaurant),
  menuItemImagesRouter,
);
apiRouter.use("/restaurants/me/menu-items", authenticate, requireRole(ROLE_NAMES.restaurant), menuItemsRouter);
apiRouter.use("/restaurants/me/categories", authenticate, requireRole(ROLE_NAMES.restaurant), menuCategoriesRouter);
apiRouter.use("/restaurants/me/cuisines", authenticate, requireRole(ROLE_NAMES.restaurant), restaurantCuisinesRouter);
apiRouter.use("/restaurants/me", authenticate, requireRole(ROLE_NAMES.restaurant), restaurantRouter);
apiRouter.use("/restaurants/:restaurantId/menu", publicRestaurantMenuRouter);
apiRouter.use("/restaurants", publicRestaurantsRouter);
apiRouter.use("/menu-items", publicMenuItemsRouter);
// Guarded here, not in the customers module: auth.module imports customers, so the reverse import would be circular.
apiRouter.use("/customers", authenticate, requireRole(ROLE_NAMES.customer), customersRouter);
apiRouter.use("/cart", authenticate, requireRole(ROLE_NAMES.customer), cartRouter);
apiRouter.use(
  "/driver",
  authenticate,
  requireRole(ROLE_NAMES.driver),
  driversRouter,
  driverFilesRouter,
  driverVehiclesRouter,
  driverAvailabilityRouter,
);
apiRouter.use("/admin/me", authenticate, requireRole(ROLE_NAMES.admin), adminRouter);
apiRouter.use("/admin/cities", authenticate, requireRole(ROLE_NAMES.admin), adminCitiesRouter);
apiRouter.use("/admin/restaurants", authenticate, requireRole(ROLE_NAMES.admin), adminRestaurantsRouter);
apiRouter.use("/admin/drivers", authenticate, requireRole(ROLE_NAMES.admin), adminDriversRouter);
apiRouter.use("/cities", citiesRouter);
apiRouter.use("/payment-methods", paymentMethodsRouter);
apiRouter.use("/cuisines", cuisinesRouter);
