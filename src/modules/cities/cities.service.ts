import type { TransactionRunner } from "../../prisma/db.js";
import type { AuditActor, AuditService } from "../audit/index.js";
import { CityAlreadyExistsError, CityNotFoundError } from "./cities.errors.js";
import { toAdminCityResponse, toCityAuditValue, toCityResponse } from "./cities.mapper.js";
import type { CitiesRepository } from "./cities.repository.js";
import { CITY_AUDIT, type AdminCityResponse, type CityResponse } from "./cities.types.js";
import type { CreateCityInput, UpdateCityInput } from "./cities.validation.js";

export class CitiesService {
  private readonly db: TransactionRunner;
  private readonly citiesRepository: CitiesRepository;
  private readonly auditService: AuditService;

  constructor(db: TransactionRunner, citiesRepository: CitiesRepository, auditService: AuditService) {
    this.db = db;
    this.citiesRepository = citiesRepository;
    this.auditService = auditService;
  }

  async listActive(): Promise<CityResponse[]> {
    const cities = await this.citiesRepository.findActive();
    return cities.map((city) => toCityResponse(city));
  }

  async isActive(cityId: string): Promise<boolean> {
    return this.citiesRepository.isActive(cityId);
  }

  async listAll(): Promise<AdminCityResponse[]> {
    const cities = await this.citiesRepository.findAll();
    return cities.map((city) => toAdminCityResponse(city));
  }

  async create(input: CreateCityInput, actor: AuditActor): Promise<AdminCityResponse> {
    if (await this.citiesRepository.existsWithNameAndCountry(input.name, input.country, null)) {
      throw new CityAlreadyExistsError();
    }

    return this.db.transaction(async (tx) => {
      const city = await this.citiesRepository.create(input, tx);
      await this.auditService.record(
        actor,
        {
          action: CITY_AUDIT.create,
          entityName: CITY_AUDIT.entityName,
          entityId: city.id,
          oldValue: null,
          newValue: toCityAuditValue(city),
        },
        tx,
      );
      return toAdminCityResponse(city);
    });
  }

  async update(cityId: string, input: UpdateCityInput, actor: AuditActor): Promise<AdminCityResponse> {
    return this.db.transaction(async (tx) => {
      await this.citiesRepository.lockById(cityId, tx);
      const current = await this.citiesRepository.findById(cityId, tx);
      if (!current) throw new CityNotFoundError();

      const placeChanged = input.name !== undefined || input.country !== undefined;
      if (
        placeChanged &&
        (await this.citiesRepository.existsWithNameAndCountry(
          input.name ?? current.name,
          input.country ?? current.country,
          cityId,
          tx,
        ))
      ) {
        throw new CityAlreadyExistsError();
      }

      await this.citiesRepository.update(cityId, input, tx);
      const updated = await this.citiesRepository.findById(cityId, tx);
      if (!updated) throw new CityNotFoundError();

      await this.auditService.record(
        actor,
        {
          action: CITY_AUDIT.update,
          entityName: CITY_AUDIT.entityName,
          entityId: cityId,
          oldValue: toCityAuditValue(current),
          newValue: toCityAuditValue(updated),
        },
        tx,
      );
      return toAdminCityResponse(updated);
    });
  }
}
