import type { Request } from "express";
import { privateFileStorage } from "../../common/storage/private-file-storage.js";
import { publicFileStorage } from "../../common/storage/public-file-storage.js";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import { db } from "../../prisma/db.js";
import { accountsService, refreshCookie } from "../auth/accounts.module.js";
import { auditService } from "../audit/index.js";
import { citiesService } from "../cities/index.js";
import { AdminDriversController } from "./controllers/admin.controller.js";
import { DriverProfileController } from "./controllers/driver.controller.js";
import { DriverAvailabilityController } from "./controllers/availability.controller.js";
import { DriverFilesController } from "./controllers/files.controller.js";
import { DriverVehiclesController } from "./controllers/vehicles.controller.js";
import { DriverDocumentsRepository } from "./driver-documents.repository.js";
import { DriverDocumentsService } from "./driver-documents.service.js";
import { DriverAvailabilityService } from "./driver-availability.service.js";
import { DriverLocationsRepository } from "./driver-locations.repository.js";
import { DriverPictureService } from "./driver-picture.service.js";
import { DriverVehiclesService } from "./driver-vehicles.service.js";
import { DriversRepository } from "./drivers.repository.js";
import { DriversService } from "./drivers.service.js";
import { buildAdminDriversRouter } from "./routes/admin.routes.js";
import { buildDriverRouter } from "./routes/driver.routes.js";
import { buildDriverAvailabilityRouter } from "./routes/availability.routes.js";
import { buildDriverFilesRouter } from "./routes/files.routes.js";
import { buildDriverVehiclesRouter } from "./routes/vehicles.routes.js";

const driversRepository = new DriversRepository(db);

export const driversService = new DriversService(
  db,
  driversRepository,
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

// Each new vehicle keeps the old row as history, so writes are limited.
const vehicleWriteLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 20, keyOf: userIdOf });

export const driverVehiclesRouter = buildDriverVehiclesRouter(
  new DriverVehiclesController(new DriverVehiclesService(db, driversRepository)),
  vehicleWriteLimiter,
);

// An app that sends a location every 5 seconds makes 12 requests a minute; the rest is room for retries.
const locationLimiter = createRateLimiter({ windowMs: 60 * 1000, limit: 60, keyOf: userIdOf });

export const driverAvailabilityRouter = buildDriverAvailabilityRouter(
  new DriverAvailabilityController(new DriverAvailabilityService(driversRepository, new DriverLocationsRepository(db))),
  locationLimiter,
);

const documentsService = new DriverDocumentsService(
  db,
  driversRepository,
  new DriverDocumentsRepository(db),
  privateFileStorage,
  auditService,
);

const uploadPictureLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyOf: userIdOf });

const uploadDocumentLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 20, keyOf: userIdOf });

export const driverFilesRouter = buildDriverFilesRouter(
  new DriverFilesController(
    new DriverPictureService(db, driversRepository, publicFileStorage),
    documentsService,
  ),
  uploadPictureLimiter,
  uploadDocumentLimiter,
);

export const adminDriversRouter = buildAdminDriversRouter(
  new AdminDriversController(driversService, documentsService),
);
