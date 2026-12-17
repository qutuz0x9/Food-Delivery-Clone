import type { Request, Response } from "express";
import type { AuthService } from "../auth.service.js";
import type { LoginDriverInput, RegisterDriverInput } from "../auth.validation.js";
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  setRefreshTokenCookie,
  type RefreshCookieConfig,
} from "../refresh-cookie.js";

export class DriverAuthController {
  private readonly authService: AuthService;
  private readonly cookie: RefreshCookieConfig;

  constructor(authService: AuthService, cookie: RefreshCookieConfig) {
    this.authService = authService;
    this.cookie = cookie;
  }

  register = async (req: Request<Record<string, string>, unknown, RegisterDriverInput>, res: Response): Promise<void> => {
    const result = await this.authService.registerDriver(req.body);

    res.status(201).json({
      success: true,
      message: "Driver account created successfully. It is now pending approval.",
      data: { driver: result.driver },
    });
  };

  login = async (req: Request<Record<string, string>, unknown, LoginDriverInput>, res: Response): Promise<void> => {
    const result = await this.authService.loginDriver(req.body, { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      data: { driver: result.driver, accessToken: result.accessToken },
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.refreshDriver(readRefreshTokenCookie(req), { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: result.accessToken },
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logoutDriver(readRefreshTokenCookie(req));

    clearRefreshTokenCookie(res, this.cookie);
    res.status(200).json({ success: true, message: "Logged out successfully", data: null });
  };
}
