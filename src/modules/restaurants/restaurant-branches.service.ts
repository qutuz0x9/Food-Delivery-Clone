import type { CitiesService } from "../cities/index.js";
import type { RestaurantBranchesRepository } from "./restaurant-branches.repository.js";
import type {
  BranchAvailabilityInput,
  CreateBranchInput,
  UpdateBranchInput,
} from "./restaurant-branches.validation.js";
import { BranchCityNotAvailableError, BranchNotFoundError, RestaurantNotFoundError } from "./restaurants.errors.js";
import { toRestaurantBranchResponse } from "./restaurants.mapper.js";
import type { RestaurantsRepository } from "./restaurants.repository.js";
import type {
  BranchAvailabilityResponse,
  BranchChanges,
  BranchWithCityRow,
  RestaurantBranchResponse,
} from "./restaurants.types.js";

const CITY_FIELD = "cityId";

const toChanges = (input: UpdateBranchInput): BranchChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as BranchChanges;

const toResponse = (branch: BranchWithCityRow | null): RestaurantBranchResponse => {
  if (!branch?.city) throw new BranchNotFoundError();
  return toRestaurantBranchResponse(branch, branch.city);
};

export class RestaurantBranchesService {
  private readonly branchesRepository: RestaurantBranchesRepository;
  private readonly restaurantsRepository: RestaurantsRepository;
  private readonly citiesService: CitiesService;

  constructor(
    branchesRepository: RestaurantBranchesRepository,
    restaurantsRepository: RestaurantsRepository,
    citiesService: CitiesService,
  ) {
    this.branchesRepository = branchesRepository;
    this.restaurantsRepository = restaurantsRepository;
    this.citiesService = citiesService;
  }

  async list(userId: string): Promise<RestaurantBranchResponse[]> {
    const restaurantId = await this.restaurantIdOf(userId);
    const branches = await this.branchesRepository.findAllOwned(restaurantId);
    return branches.map((branch) => toResponse(branch));
  }

  async createOne(userId: string, input: CreateBranchInput): Promise<RestaurantBranchResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    await this.assertCityActive(input.cityId);
    const { id } = await this.branchesRepository.create(restaurantId, input);
    return toResponse(await this.branchesRepository.findOwned(restaurantId, id));
  }

  async getOne(userId: string, branchId: string): Promise<RestaurantBranchResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    return toResponse(await this.branchesRepository.findOwned(restaurantId, branchId));
  }

  async updateOne(userId: string, branchId: string, input: UpdateBranchInput): Promise<RestaurantBranchResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    const current = await this.branchesRepository.findOwned(restaurantId, branchId);
    if (!current) throw new BranchNotFoundError();
    if (input.cityId !== undefined && input.cityId !== current.cityId) await this.assertCityActive(input.cityId);

    const count = await this.branchesRepository.updateOwned(restaurantId, branchId, toChanges(input));
    if (count === 0) throw new BranchNotFoundError();
    return toResponse(await this.branchesRepository.findOwned(restaurantId, branchId));
  }

  async setAvailability(
    userId: string,
    branchId: string,
    { availabilityStatus }: BranchAvailabilityInput,
  ): Promise<BranchAvailabilityResponse> {
    const restaurantId = await this.restaurantIdOf(userId);
    const count = await this.branchesRepository.updateOwned(restaurantId, branchId, { availabilityStatus });
    if (count === 0) throw new BranchNotFoundError();
    return { branchId, availabilityStatus };
  }

  private async assertCityActive(cityId: string): Promise<void> {
    if (!(await this.citiesService.isActive(cityId))) throw new BranchCityNotAvailableError(CITY_FIELD);
  }

  private async restaurantIdOf(userId: string): Promise<string> {
    const restaurant = await this.restaurantsRepository.findByUserId(userId);
    if (!restaurant) throw new RestaurantNotFoundError();
    return restaurant.id;
  }
}
