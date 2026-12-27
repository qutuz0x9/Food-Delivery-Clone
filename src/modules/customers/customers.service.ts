import type { DbClient, TransactionRunner, Tx } from "../../prisma/db.js";
import type { AccountsService, UserContactChanges } from "../auth/index.js";
import { CustomerNotFoundError } from "./customers.errors.js";
import { toCustomerProfileResponse } from "./customers.mapper.js";
import type {
  CustomerProfileChanges,
  CustomerRow,
  CustomersRepository,
  NewCustomerProfile,
  ProfileUser,
} from "./customers.repository.js";
import type { CustomerProfileResponse } from "./customers.types.js";
import type { UpdateCustomerProfileInput } from "./customers.validation.js";

export type CustomerProfile = CustomerRow;

const emailChanges = (email: string | undefined, currentEmail: string): UserContactChanges =>
  email === undefined || email.toLowerCase() === currentEmail.toLowerCase()
    ? {}
    : { email, normalizedEmail: email.toLowerCase(), emailVerifiedAt: null };

const phoneChanges = (phoneNumber: string | undefined, currentPhoneNumber: string): UserContactChanges =>
  phoneNumber === undefined || phoneNumber === currentPhoneNumber
    ? {}
    : { phoneNumber, phoneVerifiedAt: null };

const toContactChanges = (input: UpdateCustomerProfileInput, current: ProfileUser): UserContactChanges => ({
  ...emailChanges(input.email, current.email),
  ...phoneChanges(input.phoneNumber, current.phoneNumber),
});

const toProfileChanges = ({
  firstName,
  lastName,
  profileImageUrl,
  dateOfBirth,
  gender,
}: UpdateCustomerProfileInput): CustomerProfileChanges => ({
  ...(firstName === undefined ? {} : { firstName }),
  ...(lastName === undefined ? {} : { lastName }),
  ...(profileImageUrl === undefined ? {} : { profileImageUrl }),
  ...(dateOfBirth === undefined ? {} : { dateOfBirth }),
  ...(gender === undefined ? {} : { gender }),
});

const hasChanges = (changes: object): boolean => Object.keys(changes).length > 0;

export class CustomersService {
  private readonly db: TransactionRunner;
  private readonly customersRepository: CustomersRepository;
  private readonly accountsService: AccountsService;

  constructor(
    db: TransactionRunner,
    customersRepository: CustomersRepository,
    accountsService: AccountsService,
  ) {
    this.db = db;
    this.customersRepository = customersRepository;
    this.accountsService = accountsService;
  }

  async createProfile(
    data: NewCustomerProfile,
    client?: DbClient,
  ): Promise<CustomerProfile> {
    return this.customersRepository.createProfile(data, client);
  }

  async findProfileByUserId(userId: string): Promise<CustomerProfile | null> {
    return this.customersRepository.findByUserId(userId);
  }

  // For another module's writes that must run one at a time per customer.
  async lockProfile(customerId: string, tx: Tx): Promise<void> {
    await this.customersRepository.lockCustomer(customerId, tx);
  }

  async getProfile(userId: string): Promise<CustomerProfileResponse> {
    const customer = await this.customersRepository.findProfileByUserId(userId);
    if (!customer || !customer.user) throw new CustomerNotFoundError();

    return toCustomerProfileResponse(customer, customer.user);
  }

  async updateProfile(
    userId: string,
    input: UpdateCustomerProfileInput,
  ): Promise<CustomerProfileResponse> {
    const current = await this.customersRepository.findProfileByUserId(userId);
    if (!current?.user) throw new CustomerNotFoundError();

    if (input.email !== undefined || input.phoneNumber !== undefined) {
      await this.accountsService.verifyPassword(userId, input.currentPassword ?? "");
    }

    const contactChanges = toContactChanges(input, current.user);
    const profileChanges = toProfileChanges(input);

    const updated = await this.db.transaction(async (tx) => {
      if (hasChanges(contactChanges)) {
        await this.accountsService.updateContact(userId, contactChanges, tx);
      }
      if (hasChanges(profileChanges)) {
        await this.customersRepository.updateProfile(userId, profileChanges, tx);
      }
      const profile = await this.customersRepository.findProfileByUserId(userId, tx);
      if (!profile?.user) throw new CustomerNotFoundError();
      return { customer: profile, user: profile.user };
    });

    return toCustomerProfileResponse(updated.customer, updated.user);
  }
}
