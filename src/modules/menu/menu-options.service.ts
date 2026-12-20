import type { TransactionRunner } from "../../prisma/db.js";
import type { RestaurantsService } from "../restaurants/index.js";
import type { MenuItemsRepository } from "./menu-items.repository.js";
import type { MenuOptionsRepository } from "./menu-options.repository.js";
import type {
  CreateOptionGroupInput,
  CreateOptionValueInput,
  UpdateOptionGroupInput,
  UpdateOptionValueInput,
} from "./menu-options.validation.js";
import {
  MenuItemNotFoundError,
  OptionGroupNotFoundError,
  OptionValueNotFoundError,
} from "./menu.errors.js";
import { toOptionGroupResponse, toOptionValueResponse } from "./menu.mapper.js";
import type {
  MenuItemOptionGroupResponse,
  MenuItemOptionValueResponse,
  OptionGroupChanges,
  OptionValueChanges,
} from "./menu.types.js";

const definedOnly = <Changes>(input: object): Changes =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Changes;

export class MenuOptionsService {
  private readonly db: TransactionRunner;
  private readonly optionsRepository: MenuOptionsRepository;
  private readonly itemsRepository: MenuItemsRepository;
  private readonly restaurantsService: Pick<RestaurantsService, "requireIdByUserId">;

  constructor(
    db: TransactionRunner,
    optionsRepository: MenuOptionsRepository,
    itemsRepository: MenuItemsRepository,
    restaurantsService: Pick<RestaurantsService, "requireIdByUserId">,
  ) {
    this.db = db;
    this.optionsRepository = optionsRepository;
    this.itemsRepository = itemsRepository;
    this.restaurantsService = restaurantsService;
  }

  async listGroups(userId: string, itemId: string): Promise<MenuItemOptionGroupResponse[]> {
    await this.chain(userId, itemId);
    const groups = await this.itemsRepository.findOptionGroups(itemId);
    const values = await this.itemsRepository.findOptionValues(groups.map((group) => group.id));
    return groups.map((group) => toOptionGroupResponse(group, values));
  }

  async createGroup(userId: string, itemId: string, { values = [], ...group }: CreateOptionGroupInput): Promise<MenuItemOptionGroupResponse> {
    await this.chain(userId, itemId);
    return this.db.transaction(async (tx) => {
      const created = await this.optionsRepository.createGroup(itemId, group, tx);
      await this.optionsRepository.createValues(created.id, values, tx);
      // Read back with the list's query, so the values come in the same order as GET.
      return toOptionGroupResponse(created, await this.itemsRepository.findOptionValues([created.id], tx));
    });
  }

  async updateGroup(
    userId: string,
    itemId: string,
    groupId: string,
    input: UpdateOptionGroupInput,
  ): Promise<MenuItemOptionGroupResponse> {
    await this.chain(userId, itemId, groupId);
    const updated = await this.optionsRepository.updateGroup(itemId, groupId, definedOnly<OptionGroupChanges>(input));
    if (!updated) throw new OptionGroupNotFoundError();
    return toOptionGroupResponse(updated, await this.itemsRepository.findOptionValues([groupId]));
  }

  async deleteGroup(userId: string, itemId: string, groupId: string): Promise<void> {
    await this.chain(userId, itemId, groupId);
    const deleted = await this.db.transaction(async (tx) =>
      this.optionsRepository.deleteGroupWithValues(itemId, groupId, tx),
    );
    if (deleted === 0) throw new OptionGroupNotFoundError();
  }

  async createValue(
    userId: string,
    itemId: string,
    groupId: string,
    input: CreateOptionValueInput,
  ): Promise<MenuItemOptionValueResponse> {
    await this.chain(userId, itemId, groupId);
    const [created] = await this.optionsRepository.createValues(groupId, [input]);
    if (!created) throw new OptionGroupNotFoundError();
    return toOptionValueResponse(created);
  }

  async updateValue(
    userId: string,
    itemId: string,
    groupId: string,
    valueId: string,
    input: UpdateOptionValueInput,
  ): Promise<MenuItemOptionValueResponse> {
    await this.chain(userId, itemId, groupId);
    const updated = await this.optionsRepository.updateValue(groupId, valueId, definedOnly<OptionValueChanges>(input));
    if (!updated) throw new OptionValueNotFoundError();
    return toOptionValueResponse(updated);
  }

  async deleteValue(userId: string, itemId: string, groupId: string, valueId: string): Promise<void> {
    await this.chain(userId, itemId, groupId);
    const count = await this.optionsRepository.deleteValue(groupId, valueId);
    if (count === 0) throw new OptionValueNotFoundError();
  }

  // Proves item → restaurant, then group → item. Safe to check before writing: a row's parent id never changes.
  private async chain(userId: string, itemId: string, groupId?: string): Promise<void> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    if (!(await this.optionsRepository.isItemOwned(restaurantId, itemId))) throw new MenuItemNotFoundError();
    if (groupId !== undefined && !(await this.optionsRepository.isGroupOfItem(itemId, groupId))) {
      throw new OptionGroupNotFoundError();
    }
  }
}
