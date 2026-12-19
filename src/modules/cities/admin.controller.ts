import type { Request, Response } from "express";
// Not through audit/index.js: it loads audit.module, which builds the real db, so route tests would need a database.
import { auditActorOf } from "../audit/audit-actor.js";
import type { CitiesService } from "./cities.service.js";
import type { CityParams, CreateCityInput, UpdateCityInput } from "./cities.validation.js";

const cityIdOf = (res: Response): string => (res.locals["validated"] as { params: CityParams }).params.cityId;

export class AdminCitiesController {
  private readonly citiesService: CitiesService;

  constructor(citiesService: CitiesService) {
    this.citiesService = citiesService;
  }

  list = async (_req: Request, res: Response): Promise<void> => {
    const cities = await this.citiesService.listAll();

    res.status(200).json({ success: true, message: "Cities retrieved successfully", data: { cities } });
  };

  create = async (req: Request<Record<string, string>, unknown, CreateCityInput>, res: Response): Promise<void> => {
    const city = await this.citiesService.create(req.body, auditActorOf(req));

    res.status(201).json({ success: true, message: "City created successfully", data: { city } });
  };

  update = async (req: Request<Record<string, string>, unknown, UpdateCityInput>, res: Response): Promise<void> => {
    const city = await this.citiesService.update(cityIdOf(res), req.body, auditActorOf(req));

    res.status(200).json({ success: true, message: "City updated successfully", data: { city } });
  };
}
