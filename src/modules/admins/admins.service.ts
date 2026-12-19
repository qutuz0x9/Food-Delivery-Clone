import type { DbClient, TransactionRunner } from "../../prisma/db.js";
import type { AccountsService, UserContactChanges } from "../auth/index.js";
import { AdminNotFoundError } from "./admins.errors.js";
import { toAdminProfileResponse } from "./admins.mapper.js";
import type { AdminsRepository } from "./admins.repository.js";
import type { AdminProfileChanges, AdminProfileResponse, AdminUser } from "./admins.types.js";
import type { UpdateAdminProfileInput } from "./admins.validation.js";

const emailChanges = (email: string | undefined, currentEmail: string): UserContactChanges =>
  email === undefined || email.toLowerCase() === currentEmail.toLowerCase()
    ? {}
    : { email, normalizedEmail: email.toLowerCase(), emailVerifiedAt: null };

const phoneChanges = (phoneNumber: string | undefined, currentPhoneNumber: string): UserContactChanges =>
  phoneNumber === undefined || phoneNumber === currentPhoneNumber ? {} : { phoneNumber, phoneVerifiedAt: null };

const toContactChanges = (input: UpdateAdminProfileInput, current: AdminUser): UserContactChanges => ({
  ...emailChanges(input.email, current.email),
  ...phoneChanges(input.phoneNumber, current.phoneNumber),
});

const toProfileChanges = (input: UpdateAdminProfileInput): AdminProfileChanges => ({
  ...(input.firstName === undefined ? {} : { firstName: input.firstName }),
  ...(input.lastName === undefined ? {} : { lastName: input.lastName }),
  ...(input.profileImageUrl === undefined ? {} : { profileImageUrl: input.profileImageUrl }),
});

const hasChanges = (changes: object): boolean => Object.keys(changes).length > 0;

export class AdminsService {
  private readonly db: TransactionRunner;
  private readonly adminsRepository: AdminsRepository;
  private readonly accountsService: AccountsService;

  constructor(db: TransactionRunner, adminsRepository: AdminsRepository, accountsService: AccountsService) {
    this.db = db;
    this.adminsRepository = adminsRepository;
    this.accountsService = accountsService;
  }

  async findProfileByUserId(userId: string, client?: DbClient): Promise<AdminProfileResponse | null> {
    const admin = await this.adminsRepository.findByUserId(userId, client);
    if (!admin?.user) return null;
    return toAdminProfileResponse(admin, admin.user);
  }

  async getProfile(userId: string): Promise<AdminProfileResponse> {
    const profile = await this.findProfileByUserId(userId);
    if (!profile) throw new AdminNotFoundError();
    return profile;
  }

  async updateProfile(userId: string, input: UpdateAdminProfileInput): Promise<AdminProfileResponse> {
    const current = await this.adminsRepository.findByUserId(userId);
    if (!current?.user) throw new AdminNotFoundError();

    if (input.email !== undefined || input.phoneNumber !== undefined) {
      await this.accountsService.verifyPassword(userId, input.currentPassword ?? "");
    }

    const contactChanges = toContactChanges(input, current.user);
    const profileChanges = toProfileChanges(input);

    return this.db.transaction(async (tx) => {
      if (hasChanges(contactChanges)) await this.accountsService.updateContact(userId, contactChanges, tx);
      if (hasChanges(profileChanges)) await this.adminsRepository.updateProfile(userId, profileChanges, tx);
      const updated = await this.findProfileByUserId(userId, tx);
      if (!updated) throw new AdminNotFoundError();
      return updated;
    });
  }
}
