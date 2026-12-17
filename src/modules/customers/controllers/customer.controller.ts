import type { Request, Response } from "express";
import type { AccountsService, ChangePasswordInput, RefreshCookieConfig } from "../../auth/index.js";
// Not through auth/index.js: it loads auth.module, which imports customers, and the cycle breaks the load order.
import { clearRefreshTokenCookie } from "../../auth/refresh-cookie.js";
import type { CustomersService } from "../customers.service.js";

export class CustomerProfileController {
  private readonly customersService: CustomersService;
  private readonly accountsService: AccountsService;
  private readonly refreshCookie: RefreshCookieConfig;

  constructor(customersService: CustomersService, accountsService: AccountsService, refreshCookie: RefreshCookieConfig) {
    this.customersService = customersService;
    this.accountsService = accountsService;
    this.refreshCookie = refreshCookie;
  }

  getMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getMe ran without authenticate before it");
    const customer = await this.customersService.getProfile(req.auth.userId);

    res.status(200).json({
      success: true,
      message: "Customer profile retrieved successfully",
      data: { customer },
    });
  };

  updateMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("updateMe ran without authenticate before it");
    const customer = await this.customersService.updateProfile(req.auth.userId, req.body);

    res.status(200).json({
      success: true,
      message: "Customer profile updated successfully",
      data: { customer },
    });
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
