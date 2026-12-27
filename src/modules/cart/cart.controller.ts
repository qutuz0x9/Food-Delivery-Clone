import type { Request, Response } from "express";
import type { CartService } from "./cart.service.js";

export class CartController {
  private readonly cartService: CartService;

  constructor(cartService: CartService) {
    this.cartService = cartService;
  }

  getCart = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("getCart ran without authenticate before it");
    const cart = await this.cartService.getCart(req.auth.userId);

    res.status(200).json({
      success: true,
      message: "Cart retrieved successfully",
      data: { cart },
    });
  };

  addItem = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("addItem ran without authenticate before it");
    const cart = await this.cartService.addItem(req.auth.userId, req.body);

    res.status(201).json({
      success: true,
      message: "Item added to cart",
      data: { cart },
    });
  };
}
