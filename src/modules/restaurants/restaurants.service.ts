import { randomUUID } from "node:crypto";
import { toPagination, type Page } from "../../common/pagination.js";
import type { FileStorage } from "../../common/storage/file-storage.js";
import { isExternalUrl, publicFileUrl } from "../../common/storage/public-file-url.js";
import { logger } from "../../config/logger.js";
import type { UploadedImage } from "../../middlewares/upload-image.js";
import type { DbClient, TransactionRunner } from "../../prisma/db.js";
import type { AuditActor, AuditService } from "../audit/index.js";
import type { AccountsService, UserContactChanges } from "../auth/index.js";
import type { CitiesService } from "../cities/index.js";
import {
  BranchCityNotAvailableError,
  RestaurantNotFoundError,
  RestaurantNotPendingError,
} from "./restaurants.errors.js";
import {
  toAdminRestaurantDetail,
  toAdminRestaurantSummary,
  toPublicBranch,
  toPublicBranchSummary,
  toPublicPromotion,
  toPublicRestaurantDetail,
  toPublicRestaurantSummary,
  toRestaurantBranchResponse,
  toRestaurantProfileResponse,
} from "./restaurants.mapper.js";
import type { RestaurantsRepository } from "./restaurants.repository.js";
import {
  REGISTRATION_DECISIONS,
  RESTAURANT_AUDIT_ENTITY,
  RESTAURANT_STATUSES,
  type AdminRestaurantDetail,
  type AdminRestaurantSummary,
  type NewRestaurantProfile,
  type PublicRestaurantDetail,
  type PublicRestaurantSummary,
  type RegisteredRestaurantResponse,
  type RegistrationDecision,
  type RestaurantProfileChanges,
  type RestaurantProfileResponse,
  type RestaurantUser,
} from "./restaurants.types.js";
import type {
  AdminRestaurantListQuery,
  PublicRestaurantListQuery,
  UpdateRestaurantProfileInput,
} from "./restaurants.validation.js";

const emailChanges = (email: string | undefined, currentEmail: string): UserContactChanges =>
  email === undefined || email.toLowerCase() === currentEmail.toLowerCase()
    ? {}
    : { email, normalizedEmail: email.toLowerCase(), emailVerifiedAt: null };

const phoneChanges = (phoneNumber: string | undefined, currentPhoneNumber: string): UserContactChanges =>
  phoneNumber === undefined || phoneNumber === currentPhoneNumber ? {} : { phoneNumber, phoneVerifiedAt: null };

const toContactChanges = (input: UpdateRestaurantProfileInput, current: RestaurantUser): UserContactChanges => ({
  ...emailChanges(input.email, current.email),
  ...phoneChanges(input.phoneNumber, current.phoneNumber),
});

const toProfileChanges = (input: UpdateRestaurantProfileInput): RestaurantProfileChanges => ({
  ...(input.name === undefined ? {} : { name: input.name }),
  ...(input.description === undefined ? {} : { description: input.description }),
  ...(input.minimumOrderAmount === undefined ? {} : { minimumOrderAmount: input.minimumOrderAmount }),
  ...(input.deliveryFee === undefined ? {} : { deliveryFee: input.deliveryFee }),
  ...(input.estimatedDeliveryTime === undefined ? {} : { estimatedDeliveryTime: input.estimatedDeliveryTime }),
});

const hasChanges = (changes: object): boolean => Object.keys(changes).length > 0;

export class RestaurantsService {
  private readonly db: TransactionRunner;
  private readonly restaurantsRepository: RestaurantsRepository;
  private readonly citiesService: CitiesService;
  private readonly accountsService: AccountsService;
  private readonly auditService: AuditService;
  private readonly publicFiles: FileStorage;

  constructor(
    db: TransactionRunner,
    restaurantsRepository: RestaurantsRepository,
    citiesService: CitiesService,
    accountsService: AccountsService,
    auditService: AuditService,
    publicFiles: FileStorage,
  ) {
    this.db = db;
    this.restaurantsRepository = restaurantsRepository;
    this.citiesService = citiesService;
    this.accountsService = accountsService;
    this.auditService = auditService;
    this.publicFiles = publicFiles;
  }

  async listPublicCuisines(): Promise<string[]> {
    return this.restaurantsRepository.findPublicCuisineNames();
  }

  async listPublic(query: PublicRestaurantListQuery): Promise<Page<PublicRestaurantSummary>> {
    const { page, limit, ...filters } = query;
    const { rows, totalItems } = await this.restaurantsRepository.findPublic(filters, { page, limit });
    const items = rows.map(({ restaurant, cuisines, branches }) =>
      toPublicRestaurantSummary(
        restaurant,
        cuisines,
        branches.flatMap((branch) => (branch.city ? [toPublicBranchSummary(branch, branch.city)] : [])),
      ),
    );
    return { items, pagination: toPagination({ page, limit }, totalItems) };
  }

  async getPublicById(restaurantId: string): Promise<PublicRestaurantDetail> {
    const detail = await this.restaurantsRepository.findPublicById(restaurantId);
    if (!detail) throw new RestaurantNotFoundError();
    return toPublicRestaurantDetail(
      detail.restaurant,
      detail.cuisines,
      detail.branches.flatMap(({ branch, operatingHours }) =>
        branch.city ? [toPublicBranch(branch, branch.city, operatingHours)] : [],
      ),
      detail.activePromotions.map(toPublicPromotion),
    );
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

  async requireIdByUserId(userId: string): Promise<string> {
    const restaurant = await this.restaurantsRepository.findByUserId(userId);
    if (!restaurant) throw new RestaurantNotFoundError();
    return restaurant.id;
  }

  async getProfile(userId: string): Promise<RestaurantProfileResponse> {
    const profile = await this.findProfileByUserId(userId);
    if (!profile) throw new RestaurantNotFoundError();
    return profile;
  }

  async updateProfile(userId: string, input: UpdateRestaurantProfileInput): Promise<RestaurantProfileResponse> {
    const current = await this.restaurantsRepository.findByUserId(userId);
    if (!current?.user) throw new RestaurantNotFoundError();

    if (input.email !== undefined || input.phoneNumber !== undefined) {
      await this.accountsService.verifyPassword(userId, input.currentPassword ?? "");
    }

    const contactChanges = toContactChanges(input, current.user);
    const profileChanges = toProfileChanges(input);

    return this.db.transaction(async (tx) => {
      if (hasChanges(contactChanges)) await this.accountsService.updateContact(userId, contactChanges, tx);
      if (hasChanges(profileChanges)) await this.restaurantsRepository.updateProfile(userId, profileChanges, tx);
      const updated = await this.findProfileByUserId(userId, tx);
      if (!updated) throw new RestaurantNotFoundError();
      return updated;
    });
  }

  // A rollback can't undo an upload, so the file is stored before the row points at it and the old file goes last.
  async replaceLogo(userId: string, image: UploadedImage): Promise<string> {
    const restaurantId = await this.requireIdByUserId(userId);
    const newLogo = `restaurants/${restaurantId}/logo/${randomUUID()}.${image.extension}`;
    await this.publicFiles.put(newLogo, image.body, image.contentType);

    const oldLogo = await this.saveLogo(restaurantId, newLogo);
    if (oldLogo !== null && !isExternalUrl(oldLogo)) await this.deleteUnusedFile(oldLogo);
    return publicFileUrl(newLogo);
  }

  private async saveLogo(restaurantId: string, newLogo: string): Promise<string | null> {
    try {
      return await this.db.transaction(async (tx) => {
        await this.restaurantsRepository.lockById(restaurantId, tx);
        const oldLogo = await this.restaurantsRepository.findLogo(restaurantId, tx);
        await this.restaurantsRepository.updateLogo(restaurantId, newLogo, tx);
        return oldLogo;
      });
    } catch (error) {
      await this.deleteUnusedFile(newLogo);
      throw error;
    }
  }

  // An unused file only wastes space, so failing to delete one never fails the request.
  private async deleteUnusedFile(key: string): Promise<void> {
    try {
      await this.publicFiles.delete(key);
    } catch (error) {
      logger.warn({ err: error, key }, "unused file could not be deleted");
    }
  }

  async listForAdmin(query: AdminRestaurantListQuery): Promise<Page<AdminRestaurantSummary>> {
    const { page, limit, ...filters } = query;
    const { rows, totalItems } = await this.restaurantsRepository.findForAdmin(filters, { page, limit });
    const items = rows.flatMap((row) => (row.user ? [toAdminRestaurantSummary(row, row.user, row.branches)] : []));
    return { items, pagination: toPagination({ page, limit }, totalItems) };
  }

  async getForAdmin(restaurantId: string): Promise<AdminRestaurantDetail> {
    const restaurant = await this.restaurantsRepository.findByIdForAdmin(restaurantId);
    if (!restaurant?.user) throw new RestaurantNotFoundError();
    const branches = await this.restaurantsRepository.findBranches(restaurant.id);
    return toAdminRestaurantDetail(
      restaurant,
      restaurant.user,
      branches.flatMap((branch) => (branch.city ? [toRestaurantBranchResponse(branch, branch.city)] : [])),
    );
  }

  async decideRegistration(
    restaurantId: string,
    decision: RegistrationDecision,
    actor: AuditActor,
  ): Promise<AdminRestaurantSummary> {
    const { status, action } = REGISTRATION_DECISIONS[decision];
    return this.db.transaction(async (tx) => {
      const changed = await this.restaurantsRepository.setStatusIfPending(restaurantId, status, tx);
      if (!changed) {
        const existing = await this.restaurantsRepository.findSummaryForAdmin(restaurantId, tx);
        throw existing ? new RestaurantNotPendingError() : new RestaurantNotFoundError();
      }

      await this.auditService.record(
        actor,
        {
          action,
          entityName: RESTAURANT_AUDIT_ENTITY,
          entityId: restaurantId,
          oldValue: { status: RESTAURANT_STATUSES.pending },
          newValue: { status },
        },
        tx,
      );

      const updated = await this.restaurantsRepository.findSummaryForAdmin(restaurantId, tx);
      if (!updated?.user) throw new RestaurantNotFoundError();
      return toAdminRestaurantSummary(updated, updated.user, updated.branches);
    });
  }
}
