import type { PasswordHasher } from "../../common/password-hasher.js";
import type { DbClient, TransactionRunner } from "../../prisma/db.js";
import { InvalidAccessTokenError, InvalidCurrentPasswordError } from "./auth.errors.js";
import type { AuthRepository } from "./auth.repository.js";
import {
  REVOKED_REASONS,
  VERIFICATION_CHANNELS,
  type UserContactChanges,
  type VerificationChannel,
} from "./auth.types.js";
import type { ChangePasswordInput } from "./auth.validation.js";

const changedChannels = (changes: UserContactChanges): VerificationChannel[] => [
  ...(changes.email === undefined ? [] : [VERIFICATION_CHANNELS.email]),
  ...(changes.phoneNumber === undefined ? [] : [VERIFICATION_CHANNELS.phone]),
];

export type PasswordChange = Pick<ChangePasswordInput, "currentPassword" | "newPassword">;

export class AccountsService {
  private readonly db: TransactionRunner;
  private readonly authRepository: AuthRepository;
  private readonly hasher: PasswordHasher;

  constructor(db: TransactionRunner, authRepository: AuthRepository, hasher: PasswordHasher) {
    this.db = db;
    this.authRepository = authRepository;
    this.hasher = hasher;
  }

  async verifyPassword(userId: string, password: string): Promise<void> {
    const user = await this.authRepository.findUserById(userId);
    const matches = await this.hasher.verify(password, user?.passwordHash ?? null);
    if (!matches) throw new InvalidCurrentPasswordError();
  }

  async findEmail(userId: string, client?: DbClient): Promise<string> {
    const user = await this.authRepository.findUserById(userId, client);
    if (!user) throw new InvalidAccessTokenError();
    return user.email;
  }

  async changePassword(userId: string, change: PasswordChange): Promise<void> {
    await this.verifyPassword(userId, change.currentPassword);
    const passwordHash = await this.hasher.hash(change.newPassword);

    await this.db.transaction(async (tx) => {
      const updated = await this.authRepository.updatePasswordHash(userId, passwordHash, tx);
      if (!updated) throw new InvalidAccessTokenError();
      await this.authRepository.revokeAllRefreshTokens(userId, REVOKED_REASONS.passwordChanged, tx);
    });
  }

  async updateContact(
    userId: string,
    changes: UserContactChanges,
    client?: DbClient,
  ): Promise<void> {
    await this.authRepository.updateContact(userId, changes, client);
    await this.authRepository.deleteVerificationCodes(userId, changedChannels(changes), client);
    await this.authRepository.revokeAllRefreshTokens(userId, REVOKED_REASONS.contactChanged, client);
  }
}
