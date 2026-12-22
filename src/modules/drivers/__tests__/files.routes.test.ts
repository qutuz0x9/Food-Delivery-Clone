import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAuthenticate } from "../../../middlewares/authenticate.js";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import { requireRole } from "../../../middlewares/require-role.js";
import { ROLE_NAMES, type AuthContext } from "../../auth/auth.types.js";
import { DriverFilesController } from "../controllers/files.controller.js";
import type { DriverDocumentsService } from "../driver-documents.service.js";
import type { DriverPictureService } from "../driver-picture.service.js";
import {
  DriverDocumentLimitReachedError,
  DriverDocumentNotFoundError,
  DriverDocumentVerifiedError,
  DriverNotFoundError,
} from "../drivers.errors.js";
import type { DriverDocumentResponse } from "../drivers.types.js";
import { buildDriverFilesRouter } from "../routes/files.routes.js";

const USER_ID = "6f1c2a9e-4b7d-4c1a-9e2f-3a5b7c9d1e2f";
const DOCUMENT_ID = "75488f9f-8635-439a-9d05-8e7c88db41e1";
const PICTURE_URL = "https://files.example.com/picture.png";
const FIVE_MEGABYTES = 5 * 1024 * 1024;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pdf = Buffer.from("%PDF-1.7 content");
const auth = { Authorization: "Bearer access-token" };

const document: DriverDocumentResponse = {
  id: DOCUMENT_ID,
  documentType: "national_id",
  fileUrl: "https://signed.example.com/a.pdf",
  status: "submitted",
  expiryDate: null,
  verifiedAt: null,
  createdAt: "2026-12-22T10:00:00.000Z",
};

const passThrough: RequestHandler = (_req, _res, next) => next();

const setup = ({
  caller = { userId: USER_ID, role: ROLE_NAMES.driver },
  pictureLimiter = passThrough,
  documentLimiter = passThrough,
}: { caller?: AuthContext; pictureLimiter?: RequestHandler; documentLimiter?: RequestHandler } = {}) => {
  const authenticate = vi.fn(async (_accessToken: string): Promise<AuthContext> => caller);
  const replace = vi.fn(async (..._args: unknown[]): Promise<string> => PICTURE_URL);
  const list = vi.fn(async (..._args: unknown[]): Promise<DriverDocumentResponse[]> => [document]);
  const upload = vi.fn(async (..._args: unknown[]): Promise<DriverDocumentResponse> => document);
  const remove = vi.fn(async (..._args: unknown[]): Promise<void> => undefined);
  const controller = new DriverFilesController(
    { replace } as unknown as DriverPictureService,
    { list, upload, remove } as unknown as DriverDocumentsService,
  );
  const app = express();
  app.use(express.json());
  app.use(
    "/driver",
    createAuthenticate({ authenticate }),
    requireRole(ROLE_NAMES.driver),
    buildDriverFilesRouter(controller, pictureLimiter, documentLimiter),
  );
  app.use(errorHandler);
  return { app, replace, list, upload, remove };
};

describe("every driver file route", () => {
  it.each([
    ["POST", "/driver/profile/image"],
    ["GET", "/driver/documents"],
    ["POST", "/driver/documents"],
    ["DELETE", `/driver/documents/${DOCUMENT_ID}`],
  ] as const)("%s %s answers 401 without a token and 403 for a customer, and calls no service", async (method, path) => {
    const noToken = setup();
    const customer = setup({ caller: { userId: USER_ID, role: ROLE_NAMES.customer } });
    const verb = method.toLowerCase() as "get" | "post" | "delete";

    const unauthenticated = await request(noToken.app)[verb](path);
    const forbidden = await request(customer.app)[verb](path).set(auth);

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
    for (const { replace, list, upload, remove } of [noToken, customer]) {
      for (const service of [replace, list, upload, remove]) expect(service).not.toHaveBeenCalled();
    }
  });
});

describe("POST /driver/profile/image", () => {
  it("answers 200 with the new URL and passes the caller's id and image", async () => {
    const { app, replace } = setup();

    const res = await request(app).post("/driver/profile/image").set(auth).attach("image", png, "me.png");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Profile picture updated successfully",
      data: { profileImageUrl: PICTURE_URL },
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith(USER_ID, { body: png, contentType: "image/png", extension: "png" });
  });

  it("answers 400 for a PDF, and stores nothing", async () => {
    const { app, replace } = setup();

    const res = await request(app).post("/driver/profile/image").set(auth).attach("image", pdf, "me.png");

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["image"]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("accepts a 5 MB picture and answers 400 for one byte more", async () => {
    const { app, replace } = setup();
    const atLimit = Buffer.concat([png, Buffer.alloc(FIVE_MEGABYTES - png.length)]);

    const accepted = await request(app).post("/driver/profile/image").set(auth).attach("image", atLimit, "me.png");
    const refused = await request(app)
      .post("/driver/profile/image")
      .set(auth)
      .attach("image", Buffer.concat([atLimit, Buffer.alloc(1)]), "me.png");

    expect([accepted.status, refused.status]).toStrictEqual([200, 400]);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("answers 404 when the caller has no driver profile", async () => {
    const { app, replace } = setup();
    replace.mockRejectedValueOnce(new DriverNotFoundError());

    const res = await request(app).post("/driver/profile/image").set(auth).attach("image", png, "me.png");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("DRIVER_NOT_FOUND");
  });

  it("answers 429 once the caller is over the picture limit", async () => {
    const { app, replace } = setup({ pictureLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }) });

    await request(app).post("/driver/profile/image").set(auth).attach("image", png, "me.png");
    const res = await request(app).post("/driver/profile/image").set(auth).attach("image", png, "me.png");

    expect(res.status).toBe(429);
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("GET /driver/documents", () => {
  it("answers 200 with the caller's documents and forbids caching the signed links", async () => {
    const { app, list } = setup();

    const res = await request(app).get("/driver/documents").set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Documents retrieved successfully",
      data: { documents: [document] },
    });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(list).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });
});

describe("POST /driver/documents", () => {
  it("answers 201 with the document and passes the caller's id, the file and only the known fields", async () => {
    const { app, upload } = setup();

    const res = await request(app)
      .post("/driver/documents")
      .set(auth)
      .field("documentType", "national_id")
      .field("expiryDate", "2999-01-01")
      .field("status", "verified")
      .attach("file", pdf, "id.pdf");

    expect(res.status).toBe(201);
    expect(res.body).toStrictEqual({ success: true, message: "Document uploaded successfully", data: { document } });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      USER_ID,
      { body: pdf, contentType: "application/pdf", extension: "pdf" },
      { documentType: "national_id", expiryDate: "2999-01-01" },
    );
  });

  it("answers 400 on documentType when it is missing, and stores nothing", async () => {
    const { app, upload } = setup();

    const res = await request(app).post("/driver/documents").set(auth).attach("file", pdf, "id.pdf");

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["documentType"]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("accepts a 5 MB document and answers 400 for one byte more", async () => {
    const { app, upload } = setup();
    const atLimit = Buffer.concat([pdf, Buffer.alloc(FIVE_MEGABYTES - pdf.length)]);
    const send = (body: Buffer) =>
      request(app).post("/driver/documents").set(auth).field("documentType", "passport").attach("file", body, "id.pdf");

    const accepted = await send(atLimit);
    const refused = await send(Buffer.concat([atLimit, Buffer.alloc(1)]));

    expect([accepted.status, refused.status]).toStrictEqual([201, 400]);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("answers 409 when the driver has the maximum", async () => {
    const { app, upload } = setup();
    upload.mockRejectedValueOnce(new DriverDocumentLimitReachedError());

    const res = await request(app)
      .post("/driver/documents")
      .set(auth)
      .field("documentType", "passport")
      .attach("file", pdf, "id.pdf");

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DRIVER_DOCUMENT_LIMIT_REACHED");
  });

  it("answers 429 once the caller is over the document limit", async () => {
    const { app, upload } = setup({ documentLimiter: createRateLimiter({ windowMs: 60_000, limit: 1 }) });
    const send = () =>
      request(app).post("/driver/documents").set(auth).field("documentType", "passport").attach("file", pdf, "id.pdf");

    await send();
    const res = await send();

    expect(res.status).toBe(429);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe("DELETE /driver/documents/:documentId", () => {
  it("answers 200 with null data and passes both ids", async () => {
    const { app, remove } = setup();

    const res = await request(app).delete(`/driver/documents/${DOCUMENT_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Document removed successfully", data: null });
    expect(remove).toHaveBeenCalledExactlyOnceWith(USER_ID, DOCUMENT_ID);
  });

  it("answers 400 on documentId for an id that isn't a UUID, and removes nothing", async () => {
    const { app, remove } = setup();

    const res = await request(app).delete("/driver/documents/abc").set(auth);

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(["documentId"]);
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([
    ["not found", new DriverDocumentNotFoundError(), 404, "DRIVER_DOCUMENT_NOT_FOUND"],
    ["verified", new DriverDocumentVerifiedError(), 409, "DRIVER_DOCUMENT_VERIFIED"],
  ])("answers the service's %s error", async (_name, error, status, code) => {
    const { app, remove } = setup();
    remove.mockRejectedValueOnce(error);

    const res = await request(app).delete(`/driver/documents/${DOCUMENT_ID}`).set(auth);

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });
});
