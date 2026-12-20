import type { TransactionRunner } from "../../prisma/db.js";
import type { RestaurantBranchesRepository } from "./restaurant-branches.repository.js";
import type { RestaurantOperatingHoursRepository } from "./restaurant-operating-hours.repository.js";
import type {
  ReplaceOperatingHoursInput,
  UpdateOperatingHourInput,
} from "./restaurant-operating-hours.validation.js";
import { BranchNotFoundError, OperatingHourNotFoundError, RestaurantNotFoundError } from "./restaurants.errors.js";
import { toOperatingHourResponse } from "./restaurants.mapper.js";
import type { RestaurantsRepository } from "./restaurants.repository.js";
import type { OperatingHourChanges, OperatingHourResponse } from "./restaurants.types.js";

const toChanges = (input: UpdateOperatingHourInput): OperatingHourChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as OperatingHourChanges;

export class RestaurantOperatingHoursService {
  private readonly db: TransactionRunner;
  private readonly hoursRepository: RestaurantOperatingHoursRepository;
  private readonly branchesRepository: RestaurantBranchesRepository;
  private readonly restaurantsRepository: RestaurantsRepository;

  constructor(
    db: TransactionRunner,
    hoursRepository: RestaurantOperatingHoursRepository,
    branchesRepository: RestaurantBranchesRepository,
    restaurantsRepository: RestaurantsRepository,
  ) {
    this.db = db;
    this.hoursRepository = hoursRepository;
    this.branchesRepository = branchesRepository;
    this.restaurantsRepository = restaurantsRepository;
  }

  async list(userId: string, branchId: string): Promise<OperatingHourResponse[]> {
    await this.assertBranchOwned(userId, branchId);
    const hours = await this.hoursRepository.findByBranch(branchId);
    return hours.map((hour) => toOperatingHourResponse(hour));
  }

  async replaceWeek(
    userId: string,
    branchId: string,
    { operatingHours }: ReplaceOperatingHoursInput,
  ): Promise<OperatingHourResponse[]> {
    const restaurantId = await this.restaurantIdOf(userId);
    const week = await this.db.transaction(async (tx) => {
      if (!(await this.branchesRepository.lockOwned(restaurantId, branchId, tx))) throw new BranchNotFoundError();
      await this.hoursRepository.deleteByBranch(branchId, tx);
      return this.hoursRepository.createWeek(branchId, operatingHours, tx);
    });
    return week.map((hour) => toOperatingHourResponse(hour));
  }

  async updateOne(
    userId: string,
    branchId: string,
    operatingHourId: string,
    input: UpdateOperatingHourInput,
  ): Promise<OperatingHourResponse> {
    await this.assertBranchOwned(userId, branchId);
    const updated = await this.hoursRepository.updateOwned(branchId, operatingHourId, toChanges(input));
    if (!updated) throw new OperatingHourNotFoundError();
    return toOperatingHourResponse(updated);
  }

  private async assertBranchOwned(userId: string, branchId: string): Promise<void> {
    const restaurantId = await this.restaurantIdOf(userId);
    if (!(await this.branchesRepository.isOwned(restaurantId, branchId))) throw new BranchNotFoundError();
  }

  private async restaurantIdOf(userId: string): Promise<string> {
    const restaurant = await this.restaurantsRepository.findByUserId(userId);
    if (!restaurant) throw new RestaurantNotFoundError();
    return restaurant.id;
  }
}
