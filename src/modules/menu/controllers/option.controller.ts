import type { Request, Response } from "express";
import type { MenuOptionsService } from "../menu-options.service.js";
import type {
  CreateOptionGroupInput,
  CreateOptionValueInput,
  OptionValueParams,
  UpdateOptionGroupInput,
  UpdateOptionValueInput,
} from "../menu-options.validation.js";

const paramsOf = (res: Response) => (res.locals["validated"] as { params: OptionValueParams }).params;

const userIdOf = (req: Request): string => {
  if (!req.auth) throw new Error("A menu option route ran without authenticate before it");
  return req.auth.userId;
};

export class MenuOptionController {
  private readonly optionsService: MenuOptionsService;

  constructor(optionsService: MenuOptionsService) {
    this.optionsService = optionsService;
  }

  listGroups = async (req: Request, res: Response): Promise<void> => {
    const optionGroups = await this.optionsService.listGroups(userIdOf(req), paramsOf(res).itemId);

    res.status(200).json({ success: true, message: "Option groups retrieved successfully", data: { optionGroups } });
  };

  createGroup = async (req: Request, res: Response): Promise<void> => {
    const optionGroup = await this.optionsService.createGroup(
      userIdOf(req),
      paramsOf(res).itemId,
      req.body as CreateOptionGroupInput,
    );

    res.status(201).json({ success: true, message: "Option group created successfully", data: { optionGroup } });
  };

  updateGroup = async (req: Request, res: Response): Promise<void> => {
    const { itemId, groupId } = paramsOf(res);
    const optionGroup = await this.optionsService.updateGroup(userIdOf(req), itemId, groupId, req.body as UpdateOptionGroupInput);

    res.status(200).json({ success: true, message: "Option group updated successfully", data: { optionGroup } });
  };

  deleteGroup = async (req: Request, res: Response): Promise<void> => {
    const { itemId, groupId } = paramsOf(res);
    await this.optionsService.deleteGroup(userIdOf(req), itemId, groupId);

    res.status(200).json({ success: true, message: "Option group deleted successfully", data: null });
  };

  createValue = async (req: Request, res: Response): Promise<void> => {
    const { itemId, groupId } = paramsOf(res);
    const optionValue = await this.optionsService.createValue(userIdOf(req), itemId, groupId, req.body as CreateOptionValueInput);

    res.status(201).json({ success: true, message: "Option created successfully", data: { optionValue } });
  };

  updateValue = async (req: Request, res: Response): Promise<void> => {
    const { itemId, groupId, valueId } = paramsOf(res);
    const optionValue = await this.optionsService.updateValue(
      userIdOf(req),
      itemId,
      groupId,
      valueId,
      req.body as UpdateOptionValueInput,
    );

    res.status(200).json({ success: true, message: "Option updated successfully", data: { optionValue } });
  };

  deleteValue = async (req: Request, res: Response): Promise<void> => {
    const { itemId, groupId, valueId } = paramsOf(res);
    await this.optionsService.deleteValue(userIdOf(req), itemId, groupId, valueId);

    res.status(200).json({ success: true, message: "Option deleted successfully", data: null });
  };
}
