import type { Request, Response } from "express";
import type { DriverVehiclesService } from "../driver-vehicles.service.js";
import type { VehicleParams } from "../drivers.validation.js";

export class DriverVehiclesController {
  private readonly vehiclesService: DriverVehiclesService;

  constructor(vehiclesService: DriverVehiclesService) {
    this.vehiclesService = vehiclesService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("list vehicles ran without authenticate before it");
    const vehicles = await this.vehiclesService.list(req.auth.userId);

    res.status(200).json({ success: true, message: "Vehicles retrieved successfully", data: { vehicles } });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("create vehicle ran without authenticate before it");
    const vehicle = await this.vehiclesService.replaceActive(req.auth.userId, req.body);

    res.status(201).json({ success: true, message: "Vehicle added successfully", data: { vehicle } });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("update vehicle ran without authenticate before it");
    const { vehicleId } = res.locals["validated"].params as VehicleParams;
    const vehicle = await this.vehiclesService.update(req.auth.userId, vehicleId, req.body);

    res.status(200).json({ success: true, message: "Vehicle updated successfully", data: { vehicle } });
  };
}
