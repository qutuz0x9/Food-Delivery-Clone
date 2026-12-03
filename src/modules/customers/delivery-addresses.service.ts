import type { TransactionRunner } from "../../prisma/db.js";
import type { CitiesService } from "../cities/index.js";
import {
  CustomerNotFoundError,
  DeliveryAddressNotFoundError,
  DeliveryCityNotAvailableError,
} from "./customers.errors.js";
import type { CustomersRepository } from "./customers.repository.js";
import { toDeliveryAddressResponse } from "./delivery-addresses.mapper.js";
import type {
  DeliveryAddressChanges,
  DeliveryAddressesRepository,
  DeliveryAddressWithCityRow,
} from "./delivery-addresses.repository.js";
import type { DeliveryAddressResponse } from "./delivery-addresses.types.js";
import type { UpdateDeliveryAddressInput } from "./delivery-addresses.validation.js";

const toChanges = (input: UpdateDeliveryAddressInput): DeliveryAddressChanges =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as DeliveryAddressChanges;

const toResponse = (address: DeliveryAddressWithCityRow | null): DeliveryAddressResponse => {
  if (!address?.city) throw new DeliveryAddressNotFoundError();
  return toDeliveryAddressResponse(address, address.city);
};

export class DeliveryAddressesService {
  private readonly db: TransactionRunner;
  private readonly addressesRepository: DeliveryAddressesRepository;
  private readonly customersRepository: CustomersRepository;
  private readonly citiesService: CitiesService;

  constructor(
    db: TransactionRunner,
    addressesRepository: DeliveryAddressesRepository,
    customersRepository: CustomersRepository,
    citiesService: CitiesService,
  ) {
    this.db = db;
    this.addressesRepository = addressesRepository;
    this.customersRepository = customersRepository;
    this.citiesService = citiesService;
  }

  async getOne(userId: string, addressId: string): Promise<DeliveryAddressResponse> {
    const customerId = await this.customerIdOf(userId);
    return toResponse(await this.addressesRepository.findOwned(customerId, addressId));
  }

  async updateOne(
    userId: string,
    addressId: string,
    input: UpdateDeliveryAddressInput,
  ): Promise<DeliveryAddressResponse> {
    const customerId = await this.customerIdOf(userId);
    if (!(await this.addressesRepository.findOwned(customerId, addressId))) {
      throw new DeliveryAddressNotFoundError();
    }
    if (input.cityId !== undefined && !(await this.citiesService.isActive(input.cityId))) {
      throw new DeliveryCityNotAvailableError();
    }

    const updated = await this.db.transaction(async (tx) => {
      if (input.isDefault === true) {
        await this.addressesRepository.lockCustomer(customerId, tx);
        await this.addressesRepository.clearDefault(customerId, tx);
      }
      const count = await this.addressesRepository.updateOwned(customerId, addressId, toChanges(input), tx);
      if (count === 0) throw new DeliveryAddressNotFoundError();
      return this.addressesRepository.findOwned(customerId, addressId, tx);
    });

    return toResponse(updated);
  }

  async deleteOne(userId: string, addressId: string): Promise<void> {
    const customerId = await this.customerIdOf(userId);
    const count = await this.addressesRepository.deleteOwned(customerId, addressId);
    if (count === 0) throw new DeliveryAddressNotFoundError();
  }

  private async customerIdOf(userId: string): Promise<string> {
    const customer = await this.customersRepository.findByUserId(userId);
    if (!customer) throw new CustomerNotFoundError();
    return customer.id;
  }
}
