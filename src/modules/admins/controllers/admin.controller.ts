import type { Request, Response } from "express";
import type { AccountsService, ChangePasswordInput, RefreshCookieConfig } from "../../auth/index.js";
// Not through auth/index.js: it loads auth.module, which imports admins, and the cycle breaks the load order.
import { clearRefreshTokenCookie } from "../../auth/refresh-cookie.js";
import type { AdminsService } from "../admins.service.js";
import type { UpdateAdminProfileInput } from "../admins.validation.js";

export class AdminProfileController {
  private readonly adminsService: AdminsService;
  private readonly accountsService: AccountsService;
  private readonly refreshCookie: RefreshCookieConfig;

  constructor(adminsService: AdminsService, accountsService: AccountsService, refreshCookie: RefreshCookieConfig) {
    this.adminsService = adminsService;
    this.accountsService = accountsService;
    this.refreshCookie = refreshCookie;
  }

  getProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getProfile ran without authenticate before it");
    const admin = await this.adminsService.getProfile(req.auth.userId);

    res.status(200).json({ success: true, message: "Profile retrieved successfully", data: { admin } });
  };

  updateProfile = async (
    req: Request<Record<string, string>, unknown, UpdateAdminProfileInput>,
    res: Response,
  ): Promise<void> => {
    if (!req.auth) throw new Error("updateProfile ran without authenticate before it");
    const admin = await this.adminsService.updateProfile(req.auth.userId, req.body);

    res.status(200).json({ success: true, message: "Profile updated successfully", data: { admin } });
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
