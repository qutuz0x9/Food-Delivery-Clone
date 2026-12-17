import type { DbClient } from "../../prisma/db.js";
import type { CitiesService } from "../cities/index.js";
import { BranchCityNotAvailableError } from "./restaurants.errors.js";
import { toRestaurantBranchResponse, toRestaurantProfileResponse } from "./restaurants.mapper.js";
import type { RestaurantsRepository } from "./restaurants.repository.js";
import type {
  NewRestaurantProfile,
  RegisteredRestaurantResponse,
  RestaurantProfileResponse,
} from "./restaurants.types.js";

export class RestaurantsService {
  private readonly restaurantsRepository: RestaurantsRepository;
  private readonly citiesService: CitiesService;

  constructor(restaurantsRepository: RestaurantsRepository, citiesService: CitiesService) {
    this.restaurantsRepository = restaurantsRepository;
    this.citiesService = citiesService;
  }

  async listPublicCuisines(): Promise<string[]> {
    return this.restaurantsRepository.findPublicCuisineNames();
  }

  async assertBranchCityAvailable(cityId: string): Promise<void> {
    if (!(await this.citiesService.isActive(cityId))) throw new BranchCityNotAvailableError();
  }

  async createProfile(input: NewRestaurantProfile, client: DbClient): Promise<RegisteredRestaurantResponse> {
    const { branch, ...restaurantData } = input;
    const restaurant = await this.restaurantsRepository.createRestaurant(restaurantData, client);
    await this.restaurantsRepository.createBranch(restaurant.id, branch, client);
    const profile = await this.findProfileByUserId(restaurant.userId, client);
    const firstBranch = profile?.branches[0];
    if (!profile || !firstBranch) throw new Error(`Restaurant ${restaurant.id} was created but could not be read back`);
    return {
      restaurant: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        phoneNumber: profile.phoneNumber,
        status: profile.status,
        createdAt: profile.createdAt,
      },
      branch: firstBranch,
    };
  }

  async findProfileByUserId(userId: string, client?: DbClient): Promise<RestaurantProfileResponse | null> {
    const restaurant = await this.restaurantsRepository.findByUserId(userId, client);
    if (!restaurant?.user) return null;
    const branches = await this.restaurantsRepository.findBranches(restaurant.id, client);
    return toRestaurantProfileResponse(
      restaurant,
      restaurant.user,
      branches.flatMap((branch) => (branch.city === null ? [] : [toRestaurantBranchResponse(branch, branch.city)])),
    );
  }
}
