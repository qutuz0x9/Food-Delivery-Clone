import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../error-handler.js";
import { uploadDocument, type UploadedDocument } from "../upload-document.js";

const setup = () => {
  const handler = vi.fn((_document: UploadedDocument | undefined): void => undefined);
  const app = express();
  app.post("/", uploadDocument({ field: "file", maxMegabytes: 1 }), (req, res) => {
    handler(req.document);
    res.sendStatus(200);
  });
  app.use(errorHandler);
  return { app, handler };
};

describe("uploadDocument", () => {
  it("passes on a PDF with the type found in the file, not the declared one", async () => {
    const { app, handler } = setup();
    const pdf = Buffer.from("%PDF-1.7 content");

    const res = await request(app).post("/").attach("file", pdf, { filename: "id.html", contentType: "text/html" });

    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledExactlyOnceWith({ body: pdf, contentType: "application/pdf", extension: "pdf" });
  });

  it("answers 400 for an HTML file sent as a PDF", async () => {
    const { app, handler } = setup();

    const res = await request(app)
      .post("/")
      .attach("file", Buffer.from("<script>alert(1)</script>"), { filename: "id.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ file: "The document must be a JPEG, PNG or PDF file" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 400 without a file", async () => {
    const { app, handler } = setup();

    const res = await request(app).post("/").field("documentType", "passport");

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ file: "A document file is required" });
    expect(handler).not.toHaveBeenCalled();
  });
});
