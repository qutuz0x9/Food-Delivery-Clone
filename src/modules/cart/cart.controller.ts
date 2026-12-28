import type { Request, Response } from "express";
import type { CartService } from "./cart.service.js";
import type { CartItemParams } from "./cart.validation.js";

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

  updateItem = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("updateItem ran without authenticate before it");
    const { itemId } = res.locals["validated"].params as CartItemParams;
    const cart = await this.cartService.updateItem(req.auth.userId, itemId, req.body);

    res.status(200).json({
      success: true,
      message: "Cart item updated",
      data: { cart },
    });
  };

  removeItem = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("removeItem ran without authenticate before it");
    const { itemId } = res.locals["validated"].params as CartItemParams;
    const cart = await this.cartService.removeItem(req.auth.userId, itemId);

    res.status(200).json({
      success: true,
      message: "Item removed from cart",
      data: { cart },
    });
  };

  clearCart = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) throw new Error("clearCart ran without authenticate before it");
    await this.cartService.clearCart(req.auth.userId);

    res.status(200).json({
      success: true,
      message: "Cart cleared",
      data: null,
    });
  };
}
