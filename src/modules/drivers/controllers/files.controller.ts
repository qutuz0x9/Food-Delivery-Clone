import type { Request, Response } from "express";
import type { DriverDocumentsService } from "../driver-documents.service.js";
import type { DriverPictureService } from "../driver-picture.service.js";
import type { DriverDocumentParams, UploadDriverDocumentInput } from "../drivers.validation.js";

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A driver file route ran without authenticate before it");
  return req.auth.userId;
};

// Signed links open private files, so no cache may keep the response.
const forbidCaching = (res: Response): Response => res.set("Cache-Control", "no-store");

export class DriverFilesController {
  private readonly pictureService: DriverPictureService;
  private readonly documentsService: DriverDocumentsService;

  constructor(pictureService: DriverPictureService, documentsService: DriverDocumentsService) {
    this.pictureService = pictureService;
    this.documentsService = documentsService;
  }

  uploadPicture = async (req: Request, res: Response): Promise<void> => {
    if (!req.image) throw new Error("uploadPicture ran without uploadImage before it");
    const profileImageUrl = await this.pictureService.replace(userIdOf(req), req.image);

    res.status(200).json({ success: true, message: "Profile picture updated successfully", data: { profileImageUrl } });
  };

  listDocuments = async (req: Request, res: Response): Promise<void> => {
    const documents = await this.documentsService.list(userIdOf(req));

    forbidCaching(res)
      .status(200)
      .json({ success: true, message: "Documents retrieved successfully", data: { documents } });
  };

  uploadDocument = async (req: Request, res: Response): Promise<void> => {
    if (!req.document) throw new Error("uploadDocument ran without uploadDocument middleware before it");
    const document = await this.documentsService.upload(
      userIdOf(req),
      req.document,
      req.body as UploadDriverDocumentInput,
    );

    forbidCaching(res)
      .status(201)
      .json({ success: true, message: "Document uploaded successfully", data: { document } });
  };

  removeDocument = async (req: Request, res: Response): Promise<void> => {
    const { params } = res.locals["validated"] as { params: DriverDocumentParams };
    await this.documentsService.remove(userIdOf(req), params.documentId);

    res.status(200).json({ success: true, message: "Document removed successfully", data: null });
  };
}
