import { describe, expect, it } from "vitest";
import { detectDocumentType } from "../document-type.js";
import { detectImageType } from "../image-type.js";

const pdf = Buffer.from("%PDF-1.7 ...");

describe("detectDocumentType", () => {
  it.each([
    ["a PDF", pdf, { contentType: "application/pdf", extension: "pdf" }],
    ["a JPEG", Buffer.from([0xff, 0xd8, 0xff, 0xe0]), { contentType: "image/jpeg", extension: "jpg" }],
    [
      "a PNG",
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      { contentType: "image/png", extension: "png" },
    ],
  ])("recognises %s by its first bytes", (_name, file, expected) => {
    expect(detectDocumentType(file)).toStrictEqual(expected);
  });

  it.each([
    ["an HTML page", Buffer.from("<html><script>alert(1)</script></html>")],
    ["an SVG", Buffer.from("<svg onload='alert(1)'/>")],
    ["a PDF start cut short", Buffer.from("%PDF")],
    ["a PDF start that isn't at the beginning", Buffer.from("<script>%PDF-1.7")],
    ["an empty file", Buffer.alloc(0)],
  ])("refuses %s", (_name, file) => {
    expect(detectDocumentType(file)).toBeNull();
  });

  it("leaves a PDF refused where only images are allowed", () => {
    expect(detectImageType(pdf)).toBeNull();
  });
});
