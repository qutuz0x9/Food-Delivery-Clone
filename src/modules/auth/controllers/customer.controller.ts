import type { Request, Response } from "express";
import type { AuthService } from "../auth.service.js";
import type { LoginCustomerInput, RegisterCustomerInput } from "../auth.validation.js";
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE,
  setRefreshTokenCookie,
  type RefreshCookieConfig,
} from "../refresh-cookie.js";

export { REFRESH_TOKEN_COOKIE, type RefreshCookieConfig };

export class CustomerAuthController {
  private readonly authService: AuthService;
  private readonly cookie: RefreshCookieConfig;

  constructor(authService: AuthService, cookie: RefreshCookieConfig) {
    this.authService = authService;
    this.cookie = cookie;
  }

  register = async (req: Request<Record<string, string>, unknown, RegisterCustomerInput>, res: Response): Promise<void> => {
    const result = await this.authService.registerCustomer(req.body, { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(201).json({
      success: true,
      message: "Customer account created successfully",
      data: { customer: result.customer, accessToken: result.accessToken },
    });
  };

  login = async (req: Request<Record<string, string>, unknown, LoginCustomerInput>, res: Response): Promise<void> => {
    const result = await this.authService.loginCustomer(req.body, { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      data: { customer: result.customer, accessToken: result.accessToken },
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.refreshCustomer(readRefreshTokenCookie(req), { ipAddress: req.ip ?? null });

    setRefreshTokenCookie(res, result.refreshToken, this.cookie);
    res.status(200).json({
      success: true,
      message: "Access token refreshed successfully",
      data: { accessToken: result.accessToken },
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logoutCustomer(readRefreshTokenCookie(req));

    clearRefreshTokenCookie(res, this.cookie);
    res.status(200).json({ success: true, message: "Logged out successfully", data: null });
  };
}
