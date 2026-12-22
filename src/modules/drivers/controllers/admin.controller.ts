import type { Request, Response } from "express";
// Not through audit/index.js: it loads audit.module, which builds the real db, so route tests would need a database.
import { auditActorOf } from "../../audit/audit-actor.js";
import type { DriverDocumentsService } from "../driver-documents.service.js";
import type { DriversService } from "../drivers.service.js";
import type {
  AdminDriverDocumentParams,
  DriverParams,
  ReviewDriverDocumentInput,
  UpdateDriverStatusInput,
} from "../drivers.validation.js";

const driverIdOf = (res: Response): string => (res.locals["validated"] as { params: DriverParams }).params.driverId;

export class AdminDriversController {
  private readonly driversService: DriversService;
  private readonly documentsService: DriverDocumentsService;

  constructor(driversService: DriversService, documentsService: DriverDocumentsService) {
    this.driversService = driversService;
    this.documentsService = documentsService;
  }

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const { status } = req.body as UpdateDriverStatusInput;
    const driver = await this.driversService.setStatus(driverIdOf(res), status, auditActorOf(req));

    res.status(200).json({ success: true, message: "Driver status updated successfully", data: { driver } });
  };

  reviewDocument = async (req: Request, res: Response): Promise<void> => {
    const { params } = res.locals["validated"] as { params: AdminDriverDocumentParams };
    const { status } = req.body as ReviewDriverDocumentInput;
    const document = await this.documentsService.review(params.driverId, params.documentId, status, auditActorOf(req));

    // The signed link opens a private file, so no cache may keep the response.
    res
      .set("Cache-Control", "no-store")
      .status(200)
      .json({ success: true, message: "Document reviewed successfully", data: { document } });
  };
}
