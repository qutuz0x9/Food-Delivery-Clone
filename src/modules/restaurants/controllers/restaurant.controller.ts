import type { Request, Response } from "express";
import type { AccountsService, ChangePasswordInput, RefreshCookieConfig } from "../../auth/index.js";
// Not through auth/index.js: it loads auth.module, which imports restaurants, and the cycle breaks the load order.
import { clearRefreshTokenCookie } from "../../auth/refresh-cookie.js";
import type { RestaurantsService } from "../restaurants.service.js";
import type { UpdateRestaurantProfileInput } from "../restaurants.validation.js";

export class RestaurantProfileController {
  private readonly restaurantsService: RestaurantsService;
  private readonly accountsService: AccountsService;
  private readonly refreshCookie: RefreshCookieConfig;

  constructor(
    restaurantsService: RestaurantsService,
    accountsService: AccountsService,
    refreshCookie: RefreshCookieConfig,
  ) {
    this.restaurantsService = restaurantsService;
    this.accountsService = accountsService;
    this.refreshCookie = refreshCookie;
  }

  getProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getProfile ran without authenticate before it");
    const restaurant = await this.restaurantsService.getProfile(req.auth.userId);

    res.status(200).json({ success: true, message: "Restaurant profile retrieved successfully", data: { restaurant } });
  };

  updateProfile = async (
    req: Request<Record<string, string>, unknown, UpdateRestaurantProfileInput>,
    res: Response,
  ): Promise<void> => {
    if (!req.auth) throw new Error("updateProfile ran without authenticate before it");
    const restaurant = await this.restaurantsService.updateProfile(req.auth.userId, req.body);

    res.status(200).json({ success: true, message: "Restaurant profile updated successfully", data: { restaurant } });
  };

  uploadLogo = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("uploadLogo ran without authenticate before it");
    if (!req.image) throw new Error("uploadLogo ran without uploadImage before it");
    const logoUrl = await this.restaurantsService.replaceLogo(req.auth.userId, req.image);

    res.status(200).json({ success: true, message: "Restaurant logo updated successfully", data: { logoUrl } });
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
