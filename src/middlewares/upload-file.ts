import type { Request, RequestHandler } from "express";
import multer from "multer";
import { ValidationError } from "../common/errors/http-errors.js";
import type { ImageType } from "../common/storage/image-type.js";

export interface UploadedFile extends ImageType {
  readonly body: Buffer;
}

export interface FileUploadConfig {
  readonly field: string;
  readonly maxMegabytes: number;
}

export interface FileKind {
  readonly name: string;
  readonly missingMessage: string;
  readonly formats: string;
  readonly detect: (file: Buffer) => ImageType | null;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

const toMessage = (error: unknown, { field, maxMegabytes }: FileUploadConfig, kind: FileKind): string => {
  const code = error instanceof multer.MulterError ? error.code : undefined;
  if (code === "LIMIT_FILE_SIZE") return `The ${kind.name} must be at most ${maxMegabytes} MB`;
  if (code === "LIMIT_UNEXPECTED_FILE" || code === "LIMIT_FILE_COUNT") return `Send exactly one file, in the field "${field}"`;
  return "The upload is not a valid multipart/form-data body";
};

export const uploadFile = (
  config: FileUploadConfig,
  kind: FileKind,
  attach: (req: Request, file: UploadedFile) => void,
): RequestHandler => {
  const readFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxMegabytes * BYTES_PER_MEGABYTE, files: 1, fields: 10, fieldSize: 1024 },
  }).single(config.field);

  return (req, res, next) => {
    readFile(req, res, (error: unknown) => {
      // The file stays in memory, so every error here comes from the request itself.
      if (error) return next(new ValidationError({ [config.field]: toMessage(error, config, kind) }));
      if (!req.file) return next(new ValidationError({ [config.field]: kind.missingMessage }));

      const type = kind.detect(req.file.buffer);
      if (!type) return next(new ValidationError({ [config.field]: `The ${kind.name} must be a ${kind.formats} file` }));

      attach(req, { ...type, body: req.file.buffer });
      next();
    });
  };
};
