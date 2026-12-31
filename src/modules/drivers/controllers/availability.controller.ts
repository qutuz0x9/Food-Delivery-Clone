import type { Request, Response } from "express";
import type { DriverAvailabilityService } from "../driver-availability.service.js";

export class DriverAvailabilityController {
  private readonly availabilityService: DriverAvailabilityService;

  constructor(availabilityService: DriverAvailabilityService) {
    this.availabilityService = availabilityService;
  }

  getAvailability = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("get availability ran without authenticate before it");
    const availability = await this.availabilityService.getAvailability(req.auth.userId);

    res.status(200).json({ success: true, message: "Availability retrieved successfully", data: { availability } });
  };

  updateAvailability = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("update availability ran without authenticate before it");
    const availability = await this.availabilityService.setAvailability(req.auth.userId, req.body);

    res.status(200).json({ success: true, message: "Availability updated successfully", data: { availability } });
  };

  recordLocation = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("record location ran without authenticate before it");
    const recordedAt = await this.availabilityService.recordLocation(req.auth.userId, req.body);

    res.status(201).json({ success: true, message: "Location recorded successfully", data: { recordedAt } });
  };
}
