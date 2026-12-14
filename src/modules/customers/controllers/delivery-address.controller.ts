import type { Request, Response } from "express";
import type { DeliveryAddressesService } from "../delivery-addresses.service.js";
import type { DeliveryAddressParams } from "../delivery-addresses.validation.js";

const addressIdOf = (res: Response): string =>
  (res.locals["validated"] as { params: DeliveryAddressParams }).params.addressId;

export class DeliveryAddressController {
  private readonly addressesService: DeliveryAddressesService;

  constructor(addressesService: DeliveryAddressesService) {
    this.addressesService = addressesService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("list ran without authenticate before it");
    const addresses = await this.addressesService.list(req.auth.userId);

    res.status(200).json({
      success: true,
      message: "Delivery addresses retrieved successfully",
      data: { addresses },
    });
  };

  createOne = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("createOne ran without authenticate before it");
    const address = await this.addressesService.createOne(req.auth.userId, req.body);

    res.status(201).json({
      success: true,
      message: "Delivery address added successfully",
      data: { address },
    });
  };

  getOne = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getOne ran without authenticate before it");
    const address = await this.addressesService.getOne(req.auth.userId, addressIdOf(res));

    res.status(200).json({
      success: true,
      message: "Delivery address retrieved successfully",
      data: { address },
    });
  };

  updateOne = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("updateOne ran without authenticate before it");
    const address = await this.addressesService.updateOne(req.auth.userId, addressIdOf(res), req.body);

    res.status(200).json({
      success: true,
      message: "Delivery address updated successfully",
      data: { address },
    });
  };

  deleteOne = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("deleteOne ran without authenticate before it");
    await this.addressesService.deleteOne(req.auth.userId, addressIdOf(res));

    res.status(200).json({
      success: true,
      message: "Delivery address deleted successfully",
      data: null,
    });
  };
}
