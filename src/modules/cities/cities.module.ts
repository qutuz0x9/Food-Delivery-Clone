import { db } from "../../prisma/db.js";
import { auditService } from "../audit/index.js";
import { AdminCitiesController } from "./admin.controller.js";
import { buildAdminCitiesRouter } from "./admin.routes.js";
import { CitiesController } from "./cities.controller.js";
import { CitiesRepository } from "./cities.repository.js";
import { buildCitiesRouter } from "./cities.routes.js";
import { CitiesService } from "./cities.service.js";

export const citiesService = new CitiesService(db, new CitiesRepository(db), auditService);

export const citiesRouter = buildCitiesRouter(new CitiesController(citiesService));

export const adminCitiesRouter = buildAdminCitiesRouter(new AdminCitiesController(citiesService));
