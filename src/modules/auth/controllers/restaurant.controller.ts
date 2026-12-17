import type { Request, Response } from "express";
import type { AuthService } from "../auth.service.js";
import type { LoginRestaurantInput, RegisterRestaurantInput } from "../auth.validation.js";
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  setRefreshTokenCookie,
  type RefreshCookieConfig,
} from "../refresh-cookie.js";

export class RestaurantAuthController {
  private readonly authService: AuthService;
  private readonly cookie: RefreshCookieConfig;

  constructor(authService: AuthService, cookie: RefreshCookieConfig) {
    this.authService = authService;
    this.cookie = cookie;
  }

  register = async (
    req: Request<Record<string, string>, unknown, RegisterRestaurantInput>,
    res: Response,
  ): Promise<void> => {
    const result = await this.authService.registerRestaurant(req.body);

    res.status(201).json({
      success: true,
      message: "Restaurant account created successfully. It is now pending approval.",
      data: { restaurant: result.restaurant, branch: result.branch },
    });
  };

  login = async (req: Request<Record<string, string>, unknown, LoginRestaurantInput>, res: Response): Promise<void> => {
    const result = await this.authService.loginRestaurant(req.body, { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      data: { restaurant: result.restaurant, accessToken: result.accessToken },
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.refreshRestaurant(readRefreshTokenCookie(req), { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: result.accessToken },
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logoutRestaurant(readRefreshTokenCookie(req));

    clearRefreshTokenCookie(res, this.cookie);
    res.status(200).json({ success: true, message: "Logged out successfully", data: null });
  };
}
