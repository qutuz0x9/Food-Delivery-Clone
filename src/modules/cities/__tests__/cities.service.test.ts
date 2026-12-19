import { describe, expect, it, vi } from "vitest";
import type { TransactionRunner, Tx } from "../../../prisma/db.js";
import type { AuditActor, AuditEntry, AuditService } from "../../audit/index.js";
import { CityAlreadyExistsError, CityNotFoundError } from "../cities.errors.js";
import type { CitiesRepository, CityRow } from "../cities.repository.js";
import { CitiesService } from "../cities.service.js";
import type { CityChanges, NewCity } from "../cities.types.js";

const rows: CityRow[] = [
  { id: "city-1", name: "Alexandria", country: "Egypt", isActive: true, createdAt: "2026-10-01 00:00:00" },
  { id: "city-2", name: "Suez", country: "Egypt", isActive: false, createdAt: "2026-10-02 00:00:00" },
] as CityRow[];

const cairo = {
  id: "city-3",
  name: "Cairo",
  country: "Egypt",
  isActive: true,
  createdAt: "2026-10-03 00:00:00",
} as CityRow;

const actor: AuditActor = {
  userId: "admin-user-1",
  ipAddress: "203.0.113.7",
  userAgent: "Mozilla/5.0",
  requestId: "req-1",
};

const setup = () => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = { transaction: vi.fn(async <T>(work: (client: Tx) => Promise<T>): Promise<T> => work(tx)) };
  const repository = {
    findActive: vi.fn(async (): Promise<CityRow[]> => [rows[0] as CityRow]),
    findAll: vi.fn(async (): Promise<CityRow[]> => rows),
    findById: vi.fn(async (_cityId: string, _client?: unknown): Promise<CityRow | null> => cairo),
    existsWithNameAndCountry: vi.fn(
      async (_name: string, _country: string, _exclude: string | null, _client?: unknown): Promise<boolean> => false,
    ),
    lockById: vi.fn(async (_cityId: string, _tx: unknown): Promise<void> => undefined),
    create: vi.fn(async (_city: NewCity, _client?: unknown): Promise<CityRow> => cairo),
    update: vi.fn(async (_cityId: string, _changes: CityChanges, _client?: unknown): Promise<void> => undefined),
  };
  const audit = {
    record: vi.fn(async (_actor: AuditActor, _entry: AuditEntry, _tx: unknown): Promise<void> => undefined),
  };
  const service = new CitiesService(
    db as unknown as TransactionRunner,
    repository as unknown as CitiesRepository,
    audit as unknown as AuditService,
  );
  return { service, tx, db, repository, audit };
};

describe("CitiesService", () => {
  describe("listActive", () => {
    it("returns id, name and country only", async () => {
      const { service } = setup();

      expect(await service.listActive()).toStrictEqual([{ id: "city-1", name: "Alexandria", country: "Egypt" }]);
    });
  });

  describe("listAll", () => {
    it("returns active and inactive cities with isActive and an ISO createdAt", async () => {
      const { service } = setup();

      expect(await service.listAll()).toStrictEqual([
        { id: "city-1", name: "Alexandria", country: "Egypt", isActive: true, createdAt: "2026-10-01T00:00:00.000Z" },
        { id: "city-2", name: "Suez", country: "Egypt", isActive: false, createdAt: "2026-10-02T00:00:00.000Z" },
      ]);
    });
  });

  describe("create", () => {
    it("inserts the city and its audit row in one transaction, with no old value", async () => {
      const { service, tx, db, repository, audit } = setup();

      const city = await service.create({ name: "Cairo", country: "Egypt" }, actor);

      expect(city).toStrictEqual({
        id: "city-3",
        name: "Cairo",
        country: "Egypt",
        isActive: true,
        createdAt: "2026-10-03T00:00:00.000Z",
      });
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(repository.existsWithNameAndCountry).toHaveBeenCalledExactlyOnceWith("Cairo", "Egypt", null);
      expect(repository.create).toHaveBeenCalledExactlyOnceWith({ name: "Cairo", country: "Egypt" }, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
          action: "city.create",
          entityName: "cities",
          entityId: "city-3",
          oldValue: null,
          newValue: { name: "Cairo", country: "Egypt", isActive: true },
        },
        tx,
      );
    });

    it("throws CityAlreadyExistsError and writes nothing when the city already exists", async () => {
      const { service, db, repository, audit } = setup();
      repository.existsWithNameAndCountry.mockResolvedValue(true);

      await expect(service.create({ name: "Cairo", country: "Egypt" }, actor)).rejects.toBeInstanceOf(
        CityAlreadyExistsError,
      );
      expect(db.transaction).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("rethrows a duplicate from the insert race and writes no audit row", async () => {
      const { service, repository, audit } = setup();
      repository.create.mockRejectedValue(new CityAlreadyExistsError());

      await expect(service.create({ name: "Cairo", country: "Egypt" }, actor)).rejects.toBeInstanceOf(
        CityAlreadyExistsError,
      );
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    it("locks the city, updates it and audits the old and new values, all in the transaction", async () => {
      const { service, tx, repository, audit } = setup();
      repository.findById.mockResolvedValueOnce(cairo).mockResolvedValueOnce({ ...cairo, isActive: false });

      const city = await service.update("city-3", { isActive: false }, actor);

      expect(city.isActive).toBe(false);
      expect(repository.lockById).toHaveBeenCalledExactlyOnceWith("city-3", tx);
      expect(repository.findById).toHaveBeenNthCalledWith(1, "city-3", tx);
      expect(repository.findById).toHaveBeenNthCalledWith(2, "city-3", tx);
      expect(repository.existsWithNameAndCountry).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledExactlyOnceWith("city-3", { isActive: false }, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
          action: "city.update",
          entityName: "cities",
          entityId: "city-3",
          oldValue: { name: "Cairo", country: "Egypt", isActive: true },
          newValue: { name: "Cairo", country: "Egypt", isActive: false },
        },
        tx,
      );
    });

    it("locks before it reads the old value", async () => {
      const { service, repository } = setup();

      await service.update("city-3", { isActive: false }, actor);

      expect(repository.lockById.mock.invocationCallOrder[0]).toBeLessThan(
        repository.findById.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("checks a rename against other cities only, with the current country", async () => {
      const { service, tx, repository } = setup();

      await service.update("city-3", { name: "New Cairo" }, actor);

      expect(repository.existsWithNameAndCountry).toHaveBeenCalledExactlyOnceWith("New Cairo", "Egypt", "city-3", tx);
    });

    it("checks a country change with the current name", async () => {
      const { service, tx, repository } = setup();

      await service.update("city-3", { country: "Sudan" }, actor);

      expect(repository.existsWithNameAndCountry).toHaveBeenCalledExactlyOnceWith("Cairo", "Sudan", "city-3", tx);
    });

    it("throws CityAlreadyExistsError and updates nothing when the new name is taken", async () => {
      const { service, repository, audit } = setup();
      repository.existsWithNameAndCountry.mockResolvedValue(true);

      await expect(service.update("city-3", { name: "Giza" }, actor)).rejects.toBeInstanceOf(CityAlreadyExistsError);
      expect(repository.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("throws CityNotFoundError and updates nothing for an unknown city", async () => {
      const { service, repository, audit } = setup();
      repository.findById.mockResolvedValue(null);

      await expect(service.update("city-9", { isActive: false }, actor)).rejects.toBeInstanceOf(CityNotFoundError);
      expect(repository.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
