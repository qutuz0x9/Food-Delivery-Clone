import type { CookieOptions, Request, Response } from "express";
import type { IssuedRefreshToken } from "./auth.types.js";

export const REFRESH_TOKEN_COOKIE = "refreshToken";

export interface RefreshCookieConfig {
  readonly secure: boolean;
  readonly path: string;
}

export const refreshCookieOptions = (config: RefreshCookieConfig): CookieOptions => ({
  httpOnly: true,
  secure: config.secure,
  sameSite: "strict",
  path: config.path,
});

// Same options as when it was set: browsers match a cookie by name and path.
export const clearRefreshTokenCookie = (res: Response, config: RefreshCookieConfig): void => {
  res.clearCookie(REFRESH_TOKEN_COOKIE, refreshCookieOptions(config));
};

export const setRefreshTokenCookie = (res: Response, refreshToken: IssuedRefreshToken, config: RefreshCookieConfig): void => {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken.token, {
    ...refreshCookieOptions(config),
    maxAge: refreshToken.expiresAt.getTime() - Date.now(),
  });
};

export const readRefreshTokenCookie = (req: Request): string | undefined => {
  const cookie: unknown = req.cookies?.[REFRESH_TOKEN_COOKIE];
  return typeof cookie === "string" ? cookie : undefined;
};
