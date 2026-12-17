import { db } from "../../prisma/db.js";
import { citiesService } from "../cities/index.js";
import { DriversRepository } from "./drivers.repository.js";
import { DriversService } from "./drivers.service.js";

export const driversService = new DriversService(new DriversRepository(db), citiesService);
