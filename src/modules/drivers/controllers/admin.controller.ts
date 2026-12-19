import type { Request, Response } from "express";
// Not through audit/index.js: it loads audit.module, which builds the real db, so route tests would need a database.
import { auditActorOf } from "../../audit/audit-actor.js";
import type { DriversService } from "../drivers.service.js";
import type { DriverParams, UpdateDriverStatusInput } from "../drivers.validation.js";

const driverIdOf = (res: Response): string => (res.locals["validated"] as { params: DriverParams }).params.driverId;

export class AdminDriversController {
  private readonly driversService: DriversService;

  constructor(driversService: DriversService) {
    this.driversService = driversService;
  }

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const { status } = req.body as UpdateDriverStatusInput;
    const driver = await this.driversService.setStatus(driverIdOf(res), status, auditActorOf(req));

    res.status(200).json({ success: true, message: "Driver status updated successfully", data: { driver } });
  };
}
