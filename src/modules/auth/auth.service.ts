import type { PasswordHasher } from "../../common/password-hasher.js";
import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { TransactionRunner } from "../../prisma/db.js";
import type { AdminProfileResponse, AdminsService } from "../admins/index.js";
import type { CustomerProfile, CustomersService } from "../customers/index.js";
import type { DriverProfileResponse, DriversService } from "../drivers/index.js";
import type { RestaurantProfileResponse, RestaurantsService } from "../restaurants/index.js";
import { toCustomerResponse } from "./auth.mapper.js";
import {
  AccountNotActiveError,
  EmailAlreadyExistsError,
  InvalidAccessTokenError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  NotAnAdminError,
  NotACustomerError,
  NotADriverError,
  NotARestaurantError,
  PhoneNumberInUseError,
} from "./auth.errors.js";
import type {
  AuthRepository,
  NewRefreshToken,
  NewUser,
  UserRow,
} from "./auth.repository.js";
import {
  REVOKED_REASONS,
  ROLE_NAMES,
  type AuthContext,
  type IssuedRefreshToken,
  type LoginAdminResult,
  type LoginCustomerResult,
  type LoginDriverResult,
  type LoginRestaurantResult,
  type RefreshAdminResult,
  type RefreshCustomerResult,
  type RefreshDriverResult,
  type RefreshRestaurantResult,
  type RegisterCustomerResult,
  type RegisterDriverResult,
  type RegisterRestaurantResult,
  type RequestContext,
  type RoleName,
  type SessionTokens,
} from "./auth.types.js";
import type {
  LoginAdminInput,
  LoginCustomerInput,
  LoginDriverInput,
  LoginRestaurantInput,
  RegisterCustomerInput,
  RegisterDriverInput,
  RegisterRestaurantInput,
} from "./auth.validation.js";
import type { AccessTokenClaims, TokenService } from "./token.service.js";

interface SessionActor<TProfile> {
  readonly role: RoleName;
  readonly findProfile: (userId: string) => Promise<TProfile | null>;
  readonly notThisActor: () => Error;
  readonly hidesMissingProfileOnLogin: boolean;
}

interface ActorLogin<TProfile> {
  readonly user: UserRow;
  readonly profile: TProfile;
  readonly session: SessionTokens;
}

type LoginInput = LoginCustomerInput | LoginDriverInput | LoginRestaurantInput | LoginAdminInput;

export class AuthService {
  private readonly db: TransactionRunner;
  private readonly authRepository: AuthRepository;
  private readonly customers: CustomersService;
  private readonly drivers: DriversService;
  private readonly restaurants: RestaurantsService;
  private readonly admins: AdminsService;
  private readonly hasher: PasswordHasher;
  private readonly tokens: TokenService;
  private readonly customerActor: SessionActor<CustomerProfile>;
  private readonly driverActor: SessionActor<DriverProfileResponse>;
  private readonly restaurantActor: SessionActor<RestaurantProfileResponse>;
  private readonly adminActor: SessionActor<AdminProfileResponse>;

  constructor(
    db: TransactionRunner,
    authRepository: AuthRepository,
    customers: CustomersService,
    drivers: DriversService,
    restaurants: RestaurantsService,
    admins: AdminsService,
    hasher: PasswordHasher,
    tokens: TokenService,
  ) {
    this.db = db;
    this.authRepository = authRepository;
    this.customers = customers;
    this.drivers = drivers;
    this.restaurants = restaurants;
    this.admins = admins;
    this.hasher = hasher;
    this.tokens = tokens;
    this.customerActor = {
      role: ROLE_NAMES.customer,
      findProfile: (userId) => this.customers.findProfileByUserId(userId),
      notThisActor: () => new NotACustomerError(),
      hidesMissingProfileOnLogin: false,
    };
    this.driverActor = {
      role: ROLE_NAMES.driver,
      findProfile: (userId) => this.drivers.findProfileByUserId(userId),
      notThisActor: () => new NotADriverError(),
      // A suspended non-driver gets the same 401 as a wrong password.
      hidesMissingProfileOnLogin: true,
    };
    this.restaurantActor = {
      role: ROLE_NAMES.restaurant,
      findProfile: (userId) => this.restaurants.findProfileByUserId(userId),
      notThisActor: () => new NotARestaurantError(),
      hidesMissingProfileOnLogin: true,
    };
    this.adminActor = {
      role: ROLE_NAMES.admin,
      findProfile: (userId) => this.admins.findProfileByUserId(userId),
      notThisActor: () => new NotAnAdminError(),
      hidesMissingProfileOnLogin: true,
    };
  }

  async registerCustomer(
    input: RegisterCustomerInput,
    context: RequestContext,
  ): Promise<RegisterCustomerResult> {
    const normalizedEmail = input.email.toLowerCase();
    const emailUser =
      await this.authRepository.findUserByNormalizedEmail(normalizedEmail);
    if (emailUser) throw new EmailAlreadyExistsError();
    const phoneUser = await this.authRepository.findUserByPhoneNumber(
      input.phoneNumber,
    );
    if (phoneUser) throw new PhoneNumberInUseError();

    const roleId = await this.authRepository.findRoleIdByName(
      ROLE_NAMES.customer,
    );
    if (!roleId)
      throw new Error(
        `Role "${ROLE_NAMES.customer}" is missing from identity.roles: run the seed`,
      );
    const hashPass = await this.hasher.hash(input.password);
    const issuedRefreshToken = this.tokens.createRefreshToken();
    const result = await this.db.transaction(async (tx) => {
      const newUser: NewUser = {
        email: input.email,
        normalizedEmail: normalizedEmail,
        passwordHash: hashPass,
        phoneNumber: input.phoneNumber,
      };
      const user = await this.authRepository.createUser(newUser, tx);
      await this.authRepository.assignRole(user.id, roleId, tx);
      const customer = await this.customers.createProfile(
        {
          userId: user.id,
          firstName: input.firstName,
          lastName: input.lastName,
        },
        tx,
      );
      const newRefreshToken: NewRefreshToken = {
        userId: user.id,
        tokenHash: issuedRefreshToken.tokenHash,
        ipAddress: context.ipAddress,
        expiresAt: issuedRefreshToken.expiresAt,
      };
      await this.authRepository.createRefreshToken(newRefreshToken, tx);
      return {
        user,
        customer,
      };
    });
    const accessTokenClaims: AccessTokenClaims = {
      userId: result.user.id,
      role: ROLE_NAMES.customer,
    };
    const accessToken = this.tokens.signAccessToken(accessTokenClaims);

    const RegisterCustomerResult: RegisterCustomerResult = {
      customer: toCustomerResponse(result.user, result.customer),
      refreshToken: issuedRefreshToken,
      accessToken: accessToken,
    };

    return RegisterCustomerResult;
  }

  async loginCustomer(
    input: LoginCustomerInput,
    context: RequestContext,
  ): Promise<LoginCustomerResult> {
    const { user, profile, session } = await this.login(
      this.customerActor,
      input,
      context,
    );
    return { customer: toCustomerResponse(user, profile), ...session };
  }

  async registerDriver(
    input: RegisterDriverInput,
  ): Promise<RegisterDriverResult> {
    const normalizedEmail = input.email.toLowerCase();
    const emailUser =
      await this.authRepository.findUserByNormalizedEmail(normalizedEmail);
    if (emailUser) throw new EmailAlreadyExistsError();
    const phoneUser = await this.authRepository.findUserByPhoneNumber(
      input.phoneNumber,
    );
    if (phoneUser) throw new PhoneNumberInUseError();
    await this.drivers.assertWorkingCityAvailable(input.workingCityId);

    const roleId = await this.authRepository.findRoleIdByName(
      ROLE_NAMES.driver,
    );
    if (!roleId)
      throw new Error(
        `Role "${ROLE_NAMES.driver}" is missing from identity.roles: run the seed`,
      );
    const passwordHash = await this.hasher.hash(input.password);
    const driver = await this.db.transaction(async (tx) => {
      const newUser: NewUser = {
        email: input.email,
        normalizedEmail,
        passwordHash,
        phoneNumber: input.phoneNumber,
      };
      const user = await this.authRepository.createUser(newUser, tx);
      await this.authRepository.assignRole(user.id, roleId, tx);
      return this.drivers.createProfile(
        {
          userId: user.id,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth,
          nationalId: input.nationalId,
          licenseNumber: input.licenseNumber,
          licenseExpiryDate: input.licenseExpiryDate,
          workingCityId: input.workingCityId,
          vehicle: input.vehicle,
        },
        tx,
      );
    });
    return { driver };
  }

  async loginDriver(
    input: LoginDriverInput,
    context: RequestContext,
  ): Promise<LoginDriverResult> {
    const { profile, session } = await this.login(
      this.driverActor,
      input,
      context,
    );
    return { driver: profile, ...session };
  }

  async registerRestaurant(
    input: RegisterRestaurantInput,
  ): Promise<RegisterRestaurantResult> {
    const normalizedEmail = input.email.toLowerCase();
    const emailUser =
      await this.authRepository.findUserByNormalizedEmail(normalizedEmail);
    if (emailUser) throw new EmailAlreadyExistsError();
    const phoneUser = await this.authRepository.findUserByPhoneNumber(
      input.phoneNumber,
    );
    if (phoneUser) throw new PhoneNumberInUseError();
    await this.restaurants.assertBranchCityAvailable(input.branch.cityId);

    const roleId = await this.authRepository.findRoleIdByName(
      ROLE_NAMES.restaurant,
    );
    if (!roleId)
      throw new Error(
        `Role "${ROLE_NAMES.restaurant}" is missing from identity.roles: run the seed`,
      );
    const passwordHash = await this.hasher.hash(input.password);
    return this.db.transaction(async (tx) => {
      const newUser: NewUser = {
        email: input.email,
        normalizedEmail,
        passwordHash,
        phoneNumber: input.phoneNumber,
      };
      const user = await this.authRepository.createUser(newUser, tx);
      await this.authRepository.assignRole(user.id, roleId, tx);
      return this.restaurants.createProfile(
        {
          userId: user.id,
          name: input.name,
          description: input.description,
          branch: input.branch,
        },
        tx,
      );
    });
  }

  async loginRestaurant(
    input: LoginRestaurantInput,
    context: RequestContext,
  ): Promise<LoginRestaurantResult> {
    const { profile, session } = await this.login(
      this.restaurantActor,
      input,
      context,
    );
    return { restaurant: profile, ...session };
  }

  async loginAdmin(
    input: LoginAdminInput,
    context: RequestContext,
  ): Promise<LoginAdminResult> {
    const { profile, session } = await this.login(
      this.adminActor,
      input,
      context,
    );
    return { admin: profile, ...session };
  }

  refreshCustomer(
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<RefreshCustomerResult> {
    return this.refresh(this.customerActor, refreshToken, context);
  }

  refreshDriver(
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<RefreshDriverResult> {
    return this.refresh(this.driverActor, refreshToken, context);
  }

  refreshRestaurant(
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<RefreshRestaurantResult> {
    return this.refresh(this.restaurantActor, refreshToken, context);
  }

  refreshAdmin(
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<RefreshAdminResult> {
    return this.refresh(this.adminActor, refreshToken, context);
  }

  logoutCustomer(refreshToken: string | undefined): Promise<void> {
    return this.logout(refreshToken);
  }

  logoutDriver(refreshToken: string | undefined): Promise<void> {
    return this.logout(refreshToken);
  }

  logoutRestaurant(refreshToken: string | undefined): Promise<void> {
    return this.logout(refreshToken);
  }

  logoutAdmin(refreshToken: string | undefined): Promise<void> {
    return this.logout(refreshToken);
  }

  async authenticate(accessToken: string): Promise<AuthContext> {
    const claims = this.tokens.verifyAccessToken(accessToken);
    const user = await this.authRepository.findUserById(claims.userId);
    if (!user) throw new InvalidAccessTokenError();
    if (user.accountStatus !== "active")
      throw new AccountNotActiveError(user.accountStatus);
    const context: AuthContext = { userId: user.id, role: claims.role };
    return context;
  }

  private async login<TProfile>(
    actor: SessionActor<TProfile>,
    input: LoginInput,
    context: RequestContext,
  ): Promise<ActorLogin<TProfile>> {
    const user = await this.verifyCredentials(input);
    const profile = await actor.findProfile(user.id);
    if (!profile && actor.hidesMissingProfileOnLogin)
      throw new InvalidCredentialsError();
    if (user.accountStatus !== "active")
      throw new AccountNotActiveError(user.accountStatus);
    if (!profile) throw actor.notThisActor();
    const session = await this.startSession(user.id, actor.role, context);
    return { user, profile, session };
  }

  private async verifyCredentials(input: LoginInput): Promise<UserRow> {
    const normalizedEmail = input.email.toLowerCase();
    const user =
      await this.authRepository.findUserByNormalizedEmail(normalizedEmail);
    // Verified even without a user, so the response time doesn't reveal which emails exist.
    const passwordMatches = await this.hasher.verify(
      input.password,
      user?.passwordHash ?? null,
    );
    if (!user || !passwordMatches) throw new InvalidCredentialsError();
    return user;
  }

  private async startSession(
    userId: string,
    role: RoleName,
    context: RequestContext,
  ): Promise<SessionTokens> {
    const issuedRefreshToken = this.tokens.createRefreshToken();
    const newRefreshToken: NewRefreshToken = {
      userId,
      tokenHash: issuedRefreshToken.tokenHash,
      expiresAt: issuedRefreshToken.expiresAt,
      ipAddress: context.ipAddress,
    };
    await this.authRepository.createRefreshToken(newRefreshToken);
    const accessTokenClaims: AccessTokenClaims = { userId, role };
    return {
      accessToken: this.tokens.signAccessToken(accessTokenClaims),
      refreshToken: issuedRefreshToken,
    };
  }

  private async refresh<TProfile>(
    actor: SessionActor<TProfile>,
    refreshToken: string | undefined,
    context: RequestContext,
  ): Promise<SessionTokens> {
    if (!refreshToken) throw new InvalidRefreshTokenError("missing");
    const stored = await this.authRepository.findRefreshTokenByHash(
      this.tokens.hashRefreshToken(refreshToken),
    );
    if (!stored) throw new InvalidRefreshTokenError();
    // Checked before expiry, so a replayed expired token still revokes its chain.
    if (stored.revokedAt !== null) {
      await this.authRepository.revokeTokenChain(
        stored.id,
        REVOKED_REASONS.reuseDetected,
      );
      throw new InvalidRefreshTokenError();
    }
    if (parseUtcTimestamp(stored.expiresAt) <= new Date())
      throw new InvalidRefreshTokenError();
    const user = await this.authRepository.findUserById(stored.userId);
    if (!user) throw new InvalidRefreshTokenError();
    if (user.accountStatus !== "active")
      throw new AccountNotActiveError(user.accountStatus);
    // refresh_tokens has no role: the profile decides, so a customer's token can't mint a Driver access token.
    const profile = await actor.findProfile(user.id);
    if (!profile) throw actor.notThisActor();
    const issuedRefreshToken: IssuedRefreshToken =
      this.tokens.createRefreshToken();
    const rotated = await this.db.transaction(async (tx) => {
      const revoked = await this.authRepository.revokeRefreshTokenIfActive(
        stored.id,
        {
          reason: REVOKED_REASONS.rotated,
          replacedByToken: issuedRefreshToken.id,
        },
        tx,
      );
      if (!revoked) return false;
      const newRefreshToken: NewRefreshToken = {
        id: issuedRefreshToken.id,
        userId: stored.userId,
        tokenHash: issuedRefreshToken.tokenHash,
        expiresAt: issuedRefreshToken.expiresAt,
        ipAddress: context.ipAddress,
      };
      await this.authRepository.createRefreshToken(newRefreshToken, tx);
      return true;
    });
    // Outside the transaction, so the revocation commits even though this request fails.
    if (!rotated) {
      await this.authRepository.revokeTokenChain(
        stored.id,
        REVOKED_REASONS.reuseDetected,
      );
      throw new InvalidRefreshTokenError();
    }
    const accessTokenClaims: AccessTokenClaims = {
      userId: user.id,
      role: actor.role,
    };
    return {
      accessToken: this.tokens.signAccessToken(accessTokenClaims),
      refreshToken: issuedRefreshToken,
    };
  }

  private async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const stored = await this.authRepository.findRefreshTokenByHash(
      this.tokens.hashRefreshToken(refreshToken),
    );
    if (!stored) return;
    await this.authRepository.revokeTokenChain(
      stored.id,
      REVOKED_REASONS.logout,
    );
  }
}
