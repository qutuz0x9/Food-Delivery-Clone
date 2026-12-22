import { detectImageType, type ImageType } from "./image-type.js";

export type DocumentType = ImageType;

const PDF_SIGNATURE = Buffer.from("%PDF-");

export const detectDocumentType = (file: Buffer): DocumentType | null =>
  file.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)
    ? { contentType: "application/pdf", extension: "pdf" }
    : detectImageType(file);
