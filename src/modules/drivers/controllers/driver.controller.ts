import type { Request, Response } from "express";
import type { AccountsService, ChangePasswordInput, RefreshCookieConfig } from "../../auth/index.js";
// Not through auth/index.js: it loads auth.module, which imports drivers, and the cycle breaks the load order.
import { clearRefreshTokenCookie } from "../../auth/refresh-cookie.js";
import type { DriversService } from "../drivers.service.js";
import type { UpdateDriverProfileInput } from "../drivers.validation.js";

export class DriverProfileController {
  private readonly driversService: DriversService;
  private readonly accountsService: AccountsService;
  private readonly refreshCookie: RefreshCookieConfig;

  constructor(driversService: DriversService, accountsService: AccountsService, refreshCookie: RefreshCookieConfig) {
    this.driversService = driversService;
    this.accountsService = accountsService;
    this.refreshCookie = refreshCookie;
  }

  getProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getProfile ran without authenticate before it");
    const driver = await this.driversService.getProfile(req.auth.userId);

    res.status(200).json({ success: true, message: "Driver profile retrieved successfully", data: { driver } });
  };

  updateProfile = async (
    req: Request<Record<string, string>, unknown, UpdateDriverProfileInput>,
    res: Response,
  ): Promise<void> => {
    if (!req.auth) throw new Error("updateProfile ran without authenticate before it");
    const driver = await this.driversService.updateProfile(req.auth.userId, req.body);

    res.status(200).json({ success: true, message: "Driver profile updated successfully", data: { driver } });
  };

  changePassword = async (
    req: Request<Record<string, string>, unknown, ChangePasswordInput>,
    res: Response,
  ): Promise<void> => {
    if (!req.auth) throw new Error("changePassword ran without authenticate before it");
    await this.accountsService.changePassword(req.auth.userId, req.body);

    clearRefreshTokenCookie(res, this.refreshCookie);
    res.status(200).json({ success: true, message: "Password changed successfully", data: null });
  };
}
