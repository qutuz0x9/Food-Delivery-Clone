import type { RequestHandler } from "express";
import { detectDocumentType } from "../common/storage/document-type.js";
import { uploadFile, type FileKind, type FileUploadConfig, type UploadedFile } from "./upload-file.js";

export type UploadedDocument = UploadedFile;

declare module "express-serve-static-core" {
  interface Request {
    document?: UploadedDocument;
  }
}

const DOCUMENT: FileKind = {
  name: "document",
  missingMessage: "A document file is required",
  formats: "JPEG, PNG or PDF",
  detect: detectDocumentType,
};

export const uploadDocument = (config: FileUploadConfig): RequestHandler =>
  uploadFile(config, DOCUMENT, (req, document) => {
    req.document = document;
  });
