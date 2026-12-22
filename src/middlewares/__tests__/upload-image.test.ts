import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../error-handler.js";
import { uploadImage, type UploadedImage } from "../upload-image.js";

const ONE_MEGABYTE = 1024 * 1024;
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngOf = (size: number): Buffer => Buffer.concat([PNG_START, Buffer.alloc(size - PNG_START.length)]);

const setup = () => {
  const handler = vi.fn((_image: UploadedImage | undefined): void => undefined);
  const app = express();
  app.post("/", uploadImage({ field: "logo", maxMegabytes: 1 }), (req, res) => {
    handler(req.image);
    res.sendStatus(200);
  });
  app.use(errorHandler);
  return { app, handler };
};

describe("uploadImage", () => {
  it("passes on the bytes with the type found in the file, not the declared one", async () => {
    const { app, handler } = setup();
    const file = pngOf(100);

    const res = await request(app).post("/").attach("logo", file, { filename: "../../evil.html", contentType: "text/html" });

    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledExactlyOnceWith({ body: file, contentType: "image/png", extension: "png" });
  });

  it("accepts a file of exactly the size limit", async () => {
    const { app, handler } = setup();

    const res = await request(app).post("/").attach("logo", pngOf(ONE_MEGABYTE), "logo.png");

    expect(res.status).toBe(200);
    expect(handler.mock.calls[0]?.[0]?.body.length).toBe(ONE_MEGABYTE);
  });

  it("answers 400 for a file one byte over the limit", async () => {
    const { app, handler } = setup();

    const res = await request(app).post("/").attach("logo", pngOf(ONE_MEGABYTE + 1), "logo.png");

    expect(res.status).toBe(400);
    expect(res.body).toStrictEqual({
      success: false,
      message: "Validation failed",
      error: { code: "VALIDATION_ERROR", fields: { logo: "The image must be at most 1 MB" } },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 400 for an HTML file sent as image/png", async () => {
    const { app, handler } = setup();

    const res = await request(app)
      .post("/")
      .attach("logo", Buffer.from("<script>alert(1)</script>"), { filename: "logo.png", contentType: "image/png" });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ logo: "The image must be a JPEG or PNG file" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 400 when the file is in another field", async () => {
    const { app, handler } = setup();

    const res = await request(app).post("/").attach("photo", pngOf(100), "logo.png");

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ logo: 'Send exactly one file, in the field "logo"' });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 400 for two files", async () => {
    const { app, handler } = setup();

    const res = await request(app).post("/").attach("logo", pngOf(100), "a.png").attach("logo", pngOf(100), "b.png");

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ logo: 'Send exactly one file, in the field "logo"' });
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ["a form without a file", (app: express.Express) => request(app).post("/").field("name", "Nile Grill")],
    ["a JSON body", (app: express.Express) => request(app).post("/").send({ logo: "https://example.com/logo.png" })],
    ["no body", (app: express.Express) => request(app).post("/")],
  ])("answers 400 for %s", async (_name, send) => {
    const { app, handler } = setup();

    const res = await send(app);

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ logo: "An image file is required" });
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ["is cut off", "multipart/form-data; boundary=x", '--x\r\nContent-Disposition: form-data; name="logo"; filename="a.png"\r\n\r\nabc'],
    ["has no boundary", "multipart/form-data", "abc"],
  ])("answers 400, not 500, for a multipart body that %s", async (_name, contentType, body) => {
    const { app, handler } = setup();

    const res = await request(app).post("/").set("Content-Type", contentType).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toStrictEqual({ logo: "The upload is not a valid multipart/form-data body" });
    expect(handler).not.toHaveBeenCalled();
  });
});
