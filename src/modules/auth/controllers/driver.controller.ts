import type { Request, Response } from "express";
import type { AuthService } from "../auth.service.js";
import type { LoginDriverInput, RegisterDriverInput } from "../auth.validation.js";
import { REFRESH_TOKEN_COOKIE, refreshCookieOptions, type RefreshCookieConfig } from "../refresh-cookie.js";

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

    res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken.token, {
      ...refreshCookieOptions(this.cookie),
      maxAge: result.refreshToken.expiresAt.getTime() - Date.now(),
    });
    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      data: { driver: result.driver, accessToken: result.accessToken },
    });
  };
}
