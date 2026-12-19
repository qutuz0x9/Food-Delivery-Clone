import type { Request, Response } from "express";
import type { AuthService } from "../auth.service.js";
import type { LoginAdminInput } from "../auth.validation.js";
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  setRefreshTokenCookie,
  type RefreshCookieConfig,
} from "../refresh-cookie.js";

export class AdminAuthController {
  private readonly authService: AuthService;
  private readonly cookie: RefreshCookieConfig;

  constructor(authService: AuthService, cookie: RefreshCookieConfig) {
    this.authService = authService;
    this.cookie = cookie;
  }

  login = async (req: Request<Record<string, string>, unknown, LoginAdminInput>, res: Response): Promise<void> => {
    const result = await this.authService.loginAdmin(req.body, { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      data: { admin: result.admin, accessToken: result.accessToken },
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.refreshAdmin(readRefreshTokenCookie(req), { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: result.accessToken },
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logoutAdmin(readRefreshTokenCookie(req));

    clearRefreshTokenCookie(res, this.cookie);
    res.status(200).json({ success: true, message: "Logged out successfully", data: null });
  };
}
