import type { RequestHandler } from "express";
import multer from "multer";
import { ValidationError } from "../common/errors/http-errors.js";
import { detectImageType, type ImageType } from "../common/storage/image-type.js";

export interface UploadedImage extends ImageType {
  readonly body: Buffer;
}

declare module "express-serve-static-core" {
  interface Request {
    image?: UploadedImage;
  }
}

export interface ImageUploadConfig {
  readonly field: string;
  readonly maxMegabytes: number;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

const toMessage = (error: unknown, { field, maxMegabytes }: ImageUploadConfig): string => {
  const code = error instanceof multer.MulterError ? error.code : undefined;
  if (code === "LIMIT_FILE_SIZE") return `The image must be at most ${maxMegabytes} MB`;
  if (code === "LIMIT_UNEXPECTED_FILE" || code === "LIMIT_FILE_COUNT") return `Send exactly one file, in the field "${field}"`;
  return "The upload is not a valid multipart/form-data body";
};

export const uploadImage = (config: ImageUploadConfig): RequestHandler => {
  const readFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxMegabytes * BYTES_PER_MEGABYTE, files: 1, fields: 10, fieldSize: 1024 },
  }).single(config.field);

  return (req, res, next) => {
    readFile(req, res, (error: unknown) => {
      // The file stays in memory, so every error here comes from the request itself.
      if (error) return next(new ValidationError({ [config.field]: toMessage(error, config) }));
      if (!req.file) return next(new ValidationError({ [config.field]: "An image file is required" }));

      const type = detectImageType(req.file.buffer);
      if (!type) return next(new ValidationError({ [config.field]: "The image must be a JPEG or PNG file" }));

      req.image = { ...type, body: req.file.buffer };
      next();
    });
  };
};
