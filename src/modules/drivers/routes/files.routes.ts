import { Router, type RequestHandler } from "express";
import { uploadDocument } from "../../../middlewares/upload-document.js";
import { uploadImage } from "../../../middlewares/upload-image.js";
import { validate } from "../../../middlewares/validate.js";
import type { DriverFilesController } from "../controllers/files.controller.js";
import { driverDocumentParamsSchema, uploadDriverDocumentSchema } from "../drivers.validation.js";

const MAX_FILE_MEGABYTES = 5;

// Mounted at /driver behind authenticate and requireRole(Driver).
export const buildDriverFilesRouter = (
  controller: DriverFilesController,
  uploadPictureLimiter: RequestHandler,
  uploadDocumentLimiter: RequestHandler,
): Router => {
  const router = Router();
  router.post(
    "/profile/image",
    uploadPictureLimiter,
    uploadImage({ field: "image", maxMegabytes: MAX_FILE_MEGABYTES }),
    controller.uploadPicture,
  );
  router.get("/documents", controller.listDocuments);
  router.post(
    "/documents",
    uploadDocumentLimiter,
    uploadDocument({ field: "file", maxMegabytes: MAX_FILE_MEGABYTES }),
    validate({ body: uploadDriverDocumentSchema }),
    controller.uploadDocument,
  );
  router.delete("/documents/:documentId", validate({ params: driverDocumentParamsSchema }), controller.removeDocument);
  return router;
};
