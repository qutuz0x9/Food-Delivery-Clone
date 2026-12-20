import type { RestaurantsService } from "../restaurants/index.js";
import type { MenuCategoriesRepository } from "./menu-categories.repository.js";
import type { CreateMenuCategoryInput, UpdateMenuCategoryInput } from "./menu-categories.validation.js";
import { MenuCategoryNotFoundError } from "./menu.errors.js";
import { toMenuCategoryResponse } from "./menu.mapper.js";
import type { MenuCategoryChanges, MenuCategoryResponse } from "./menu.types.js";

const toChanges = (input: UpdateMenuCategoryInput): MenuCategoryChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as MenuCategoryChanges;

export class MenuCategoriesService {
  private readonly categoriesRepository: MenuCategoriesRepository;
  private readonly restaurantsService: Pick<RestaurantsService, "requireIdByUserId">;

  constructor(
    categoriesRepository: MenuCategoriesRepository,
    restaurantsService: Pick<RestaurantsService, "requireIdByUserId">,
  ) {
    this.categoriesRepository = categoriesRepository;
    this.restaurantsService = restaurantsService;
  }

  async list(userId: string): Promise<MenuCategoryResponse[]> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const categories = await this.categoriesRepository.findAllOwned(restaurantId);
    return categories.map((category) => toMenuCategoryResponse(category));
  }

  async createOne(userId: string, input: CreateMenuCategoryInput): Promise<MenuCategoryResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    return toMenuCategoryResponse(await this.categoriesRepository.create(restaurantId, input));
  }

  async getOne(userId: string, categoryId: string): Promise<MenuCategoryResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const category = await this.categoriesRepository.findOwned(restaurantId, categoryId);
    if (!category) throw new MenuCategoryNotFoundError();
    return toMenuCategoryResponse(category);
  }

  async updateOne(userId: string, categoryId: string, input: UpdateMenuCategoryInput): Promise<MenuCategoryResponse> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const updated = await this.categoriesRepository.updateOwned(restaurantId, categoryId, toChanges(input));
    if (!updated) throw new MenuCategoryNotFoundError();
    return toMenuCategoryResponse(updated);
  }

  async deleteOne(userId: string, categoryId: string): Promise<void> {
    const restaurantId = await this.restaurantsService.requireIdByUserId(userId);
    const count = await this.categoriesRepository.deleteOwned(restaurantId, categoryId);
    if (count === 0) throw new MenuCategoryNotFoundError();
  }
}
