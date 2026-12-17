import type { CookieOptions, Response } from "express";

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
