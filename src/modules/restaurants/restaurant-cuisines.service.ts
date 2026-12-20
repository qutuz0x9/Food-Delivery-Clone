import type { RestaurantCuisinesRepository } from "./restaurant-cuisines.repository.js";
import type { CreateCuisineInput, UpdateCuisineInput } from "./restaurant-cuisines.validation.js";
import { CuisineNotFoundError, RestaurantNotFoundError } from "./restaurants.errors.js";
import { toCuisineResponse } from "./restaurants.mapper.js";
import type { RestaurantsRepository } from "./restaurants.repository.js";
import type { CuisineChanges, CuisineResponse } from "./restaurants.types.js";

const toChanges = (input: UpdateCuisineInput): CuisineChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as CuisineChanges;

export class RestaurantCuisinesService {
  private readonly cuisinesRepository: RestaurantCuisinesRepository;
  private readonly restaurantsRepository: RestaurantsRepository;

  constructor(cuisinesRepository: RestaurantCuisinesRepository, restaurantsRepository: RestaurantsRepository) {
    this.cuisinesRepository = cuisinesRepository;
    this.restaurantsRepository = restaurantsRepository;
  }

  async list(userId: string): Promise<CuisineResponse[]> {
    const restaurantId = await this.restaurantIdOf(userId);
    const cuisines = await this.cuisinesRepository.findAllOwned(restaurantId);
    return cuisines.map((cuisine) => toCuisineResponse(cuisine));
  }

  async createOne(userId: string, input: CreateCuisineInput): Promise<CuisineResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    return toCuisineResponse(await this.cuisinesRepository.create(restaurantId, input));
  }

  async updateOne(userId: string, cuisineId: string, input: UpdateCuisineInput): Promise<CuisineResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    const updated = await this.cuisinesRepository.updateOwned(restaurantId, cuisineId, toChanges(input));
    if (!updated) throw new CuisineNotFoundError();
    return toCuisineResponse(updated);
  }

  async deleteOne(userId: string, cuisineId: string): Promise<void> {
    const restaurantId = await this.restaurantIdOf(userId);
    const count = await this.cuisinesRepository.deleteOwned(restaurantId, cuisineId);
    if (count === 0) throw new CuisineNotFoundError();
  }

  private async restaurantIdOf(userId: string): Promise<string> {
    const restaurant = await this.restaurantsRepository.findByUserId(userId);
    if (!restaurant) throw new RestaurantNotFoundError();
    return restaurant.id;
  }
}
