import type { PasswordHasher } from "../../common/password-hasher.js";
import type { DbClient } from "../../prisma/db.js";
import { InvalidCurrentPasswordError } from "./auth.errors.js";
import type { AuthRepository } from "./auth.repository.js";
import {
  REVOKED_REASONS,
  VERIFICATION_CHANNELS,
  type UserContactChanges,
  type VerificationChannel,
} from "./auth.types.js";

const changedChannels = (changes: UserContactChanges): VerificationChannel[] => [
  ...(changes.email === undefined ? [] : [VERIFICATION_CHANNELS.email]),
  ...(changes.phoneNumber === undefined ? [] : [VERIFICATION_CHANNELS.phone]),
];

export class AccountsService {
  private readonly authRepository: AuthRepository;
  private readonly hasher: PasswordHasher;

  constructor(authRepository: AuthRepository, hasher: PasswordHasher) {
    this.authRepository = authRepository;
    this.hasher = hasher;
  }

  async verifyPassword(userId: string, password: string): Promise<void> {
    const user = await this.authRepository.findUserById(userId);
    const matches = await this.hasher.verify(password, user?.passwordHash ?? null);
    if (!matches) throw new InvalidCurrentPasswordError();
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
