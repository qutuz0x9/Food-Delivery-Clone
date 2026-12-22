import type { RequestHandler } from "express";
import { detectImageType } from "../common/storage/image-type.js";
import { uploadFile, type FileKind, type FileUploadConfig, type UploadedFile } from "./upload-file.js";

export type UploadedImage = UploadedFile;

declare module "express-serve-static-core" {
  interface Request {
    image?: UploadedImage;
  }
}

const IMAGE: FileKind = {
  name: "image",
  missingMessage: "An image file is required",
  formats: "JPEG or PNG",
  detect: detectImageType,
};

export const uploadImage = (config: FileUploadConfig): RequestHandler =>
  uploadFile(config, IMAGE, (req, image) => {
    req.image = image;
  });
