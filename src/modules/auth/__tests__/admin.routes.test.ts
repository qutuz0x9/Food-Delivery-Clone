import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../../middlewares/error-handler.js";
import { createRateLimiter } from "../../../middlewares/rate-limit.js";
import type { AdminProfileResponse } from "../../admins/index.js";
import {
  AccountNotActiveError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  NotAnAdminError,
} from "../auth.errors.js";
import type { AuthService } from "../auth.service.js";
import type { LoginAdminResult, RefreshAdminResult } from "../auth.types.js";
import { AdminAuthController } from "../controllers/admin.controller.js";
import { buildAdminAuthRouter } from "../routes/admin.routes.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE = "/api/v1/auth";

const loginBody = { email: "nour.adel@example.com", password: "StrongPassword123!" };

const admin: AdminProfileResponse = {
  id: "admin-1",
  firstName: "Nour",
  lastName: "Adel",
  email: "nour.adel@example.com",
  phoneNumber: "+201000000001",
  profileImageUrl: null,
  createdAt: "2026-08-21T10:00:00.000Z",
  updatedAt: null,
};

const loggedIn = (): LoginAdminResult => ({
  admin,
  accessToken: "access-token",
  refreshToken: {
    id: "token-1",
    token: "raw-refresh-token",
    tokenHash: "refresh-token-hash",
    expiresAt: new Date(Date.now() + 7 * DAY_MS),
  },
});

const setup = ({ loginLimit = 100 }: { loginLimit?: number } = {}) => {
  const loginAdmin = vi.fn(async (_input: unknown, _context: unknown): Promise<LoginAdminResult> => loggedIn());
  const refreshAdmin = vi.fn(
    async (_token: string | undefined, _context: unknown): Promise<RefreshAdminResult> => ({
      accessToken: "new-access-token",
      refreshToken: { ...loggedIn().refreshToken, token: "new-raw-refresh-token" },
    }),
  );
  const logoutAdmin = vi.fn(async (_token: string | undefined): Promise<void> => undefined);
  const controller = new AdminAuthController(
    { loginAdmin, refreshAdmin, logoutAdmin } as unknown as AuthService,
    { secure: false, path: BASE },
  );
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(BASE, buildAdminAuthRouter(controller, createRateLimiter({ windowMs: 60_000, limit: loginLimit })));
  app.use(errorHandler);
  return { app, loginAdmin, refreshAdmin, logoutAdmin };
};

describe("POST /api/v1/auth/register/admin", () => {
  it("does not exist, because admins are never self-registered", async () => {
    const { app } = setup();

    const res = await request(app).post(`${BASE}/register/admin`).send(loginBody);

    expect(res.status).toBe(404);
  });
});

describe("POST /api/v1/auth/login/admin", () => {
  it("returns 200 with the profile and access token, and the refresh token only in an HttpOnly cookie", async () => {
    const { app, loginAdmin } = setup();

    const res = await request(app).post(`${BASE}/login/admin`).send(loginBody);

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Logged in successfully",
      data: { admin, accessToken: "access-token" },
    });
    expect(res.text).not.toContain("raw-refresh-token");
    expect(loginAdmin).toHaveBeenCalledExactlyOnceWith(loginBody, { ipAddress: expect.any(String) });

    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=raw-refresh-token;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/v1/auth;");
  });

  it("returns 400 VALIDATION_ERROR for an invalid email and does not call the service", async () => {
    const { app, loginAdmin } = setup();

    const res = await request(app)
      .post(`${BASE}/login/admin`)
      .send({ ...loginBody, email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields)).toEqual(["email"]);
    expect(loginAdmin).not.toHaveBeenCalled();
  });

  it("returns 401 INVALID_CREDENTIALS and no cookie when the service rejects the credentials", async () => {
    const { app, loginAdmin } = setup();
    loginAdmin.mockRejectedValue(new InvalidCredentialsError());

    const res = await request(app).post(`${BASE}/login/admin`).send(loginBody);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 403 with the account status code and no cookie for a suspended account", async () => {
    const { app, loginAdmin } = setup();
    loginAdmin.mockRejectedValue(new AccountNotActiveError("suspended"));

    const res = await request(app).post(`${BASE}/login/admin`).send(loginBody);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 429 once the IP is over the login limit, counting malformed attempts too", async () => {
    const { app, loginAdmin } = setup({ loginLimit: 2 });

    await request(app).post(`${BASE}/login/admin`).send({});
    await request(app).post(`${BASE}/login/admin`).send(loginBody);
    const res = await request(app).post(`${BASE}/login/admin`).send(loginBody);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(loginAdmin).toHaveBeenCalledTimes(1);
  });

  it("doesn't count refresh and logout against the login limit", async () => {
    const { app } = setup({ loginLimit: 1 });

    await request(app).post(`${BASE}/refresh/admin`).set("Cookie", "refreshToken=raw-old-token");
    await request(app).post(`${BASE}/logout/admin`);
    const res = await request(app).post(`${BASE}/login/admin`).send(loginBody);

    expect(res.status).toBe(200);
  });
});

describe("POST /api/v1/auth/refresh/admin", () => {
  it("returns 200 with only the access token in the body, and the new refresh token in the cookie", async () => {
    const { app, refreshAdmin } = setup();

    const res = await request(app).post(`${BASE}/refresh/admin`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: "new-access-token" },
    });
    expect(refreshAdmin).toHaveBeenCalledExactlyOnceWith("raw-old-token", { ipAddress: expect.any(String) });
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^refreshToken=new-raw-refresh-token;/);
    expect(cookie).toContain("Path=/api/v1/auth;");
  });

  it("passes undefined when there is no cookie, and answers its 401 without a cookie", async () => {
    const { app, refreshAdmin } = setup();
    refreshAdmin.mockRejectedValueOnce(new InvalidRefreshTokenError("missing"));

    const res = await request(app).post(`${BASE}/refresh/admin`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    expect(refreshAdmin.mock.calls[0]?.[0]).toBeUndefined();
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("answers 403 FORBIDDEN without a cookie when the token belongs to another actor", async () => {
    const { app, refreshAdmin } = setup();
    refreshAdmin.mockRejectedValueOnce(new NotAnAdminError());

    const res = await request(app).post(`${BASE}/refresh/admin`).set("Cookie", "refreshToken=customer-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("POST /api/v1/auth/logout/admin", () => {
  it("needs no Authorization header, revokes the cookie's token and clears the cookie", async () => {
    const { app, logoutAdmin } = setup();

    const res = await request(app).post(`${BASE}/logout/admin`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ success: true, message: "Logged out successfully", data: null });
    expect(logoutAdmin).toHaveBeenCalledExactlyOnceWith("raw-old-token");
    expect(res.headers["set-cookie"]).toStrictEqual([
      "refreshToken=; Path=/api/v1/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict",
    ]);
  });

  it("answers 200 and clears the cookie without a cookie", async () => {
    const { app, logoutAdmin } = setup();

    const res = await request(app).post(`${BASE}/logout/admin`);

    expect(res.status).toBe(200);
    expect(logoutAdmin).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^refreshToken=;/);
  });

  it("answers 500 and keeps the cookie when the service fails, so a retry can finish the logout", async () => {
    const { app, logoutAdmin } = setup();
    logoutAdmin.mockRejectedValueOnce(new Error("database down"));

    const res = await request(app).post(`${BASE}/logout/admin`).set("Cookie", "refreshToken=raw-old-token");

    expect(res.status).toBe(500);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
