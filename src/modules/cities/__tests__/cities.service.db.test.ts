import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PasswordHasher } from "../../../common/password-hasher.js";
import { db } from "../../../prisma/db.js";
import { assertTestDatabase } from "../../../test/assert-test-database.js";
import { keepTestData } from "../../../test/keep-test-data.js";
import { AuditRepository } from "../../audit/audit.repository.js";
import { AuditService } from "../../audit/audit.service.js";
import { AccountsService } from "../../auth/accounts.service.js";
import { AuthRepository } from "../../auth/auth.repository.js";
import { CitiesRepository } from "../cities.repository.js";
import { CitiesService } from "../cities.service.js";

const createdUserIds: string[] = [];
const createdCityIds: string[] = [];

const createAdminUser = async (): Promise<{ userId: string; email: string }> => {
  const id = randomUUID();
  const user = await db.orm.identity.User.create({
    email: `Admin-${id}@Example.com`,
    normalizedEmail: `admin-${id}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2010${randomUUID().replace(/\D/g, "").padEnd(8, "7").slice(0, 8)}`,
  });
  createdUserIds.push(user.id);
  return { userId: user.id, email: user.email };
};

const setup = () => {
  const auditRepository = new AuditRepository(db);
  const service = new CitiesService(
    db,
    new CitiesRepository(db),
    new AuditService(auditRepository, new AccountsService(db, new AuthRepository(db), new PasswordHasher())),
  );
  return { service, auditRepository };
};

const actorFor = (userId: string) => ({ userId, ipAddress: "203.0.113.7", userAgent: "unknown", requestId: "req-1" });

const auditRowsFor = (cityId: string) => db.orm.identity.AuditLog.where({ entityId: cityId }).all();

beforeAll(() => {
  assertTestDatabase();
});

afterEach(async () => {
  const userIds = createdUserIds.splice(0);
  const cityIds = createdCityIds.splice(0);
  vi.restoreAllMocks();
  if (keepTestData) return;
  for (const userId of userIds) await db.orm.identity.AuditLog.where({ userId }).deleteAndCount();
  for (const id of cityIds) await db.orm.public.City.where({ id }).deleteAndCount();
  for (const id of userIds) await db.orm.identity.User.where({ id }).deleteAndCount();
});

afterAll(async () => {
  await db.close();
});

describe("CitiesService (database)", () => {
  describe("create", () => {
    it("commits the city and one audit row with the actor's email snapshot", async () => {
      const { service } = setup();
      const admin = await createAdminUser();
      const name = `City ${randomUUID()}`;

      const city = await service.create({ name, country: "Egypt" }, actorFor(admin.userId));
      createdCityIds.push(city.id);

      const rows = await auditRowsFor(city.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: admin.userId,
        actorEmail: admin.email,
        action: "city.create",
        entityName: "cities",
        oldValue: null,
        newValue: { name, country: "Egypt", isActive: true },
        userAgent: "unknown",
        requestId: "req-1",
      });
    });

    it("rolls the city back when the audit insert fails", async () => {
      const { service, auditRepository } = setup();
      const admin = await createAdminUser();
      const name = `City ${randomUUID()}`;
      vi.spyOn(auditRepository, "create").mockRejectedValueOnce(new Error("audit write failed"));

      await expect(service.create({ name, country: "Egypt" }, actorFor(admin.userId))).rejects.toThrow(
        "audit write failed",
      );

      expect(await db.orm.public.City.where({ name: name as never }).first()).toBeNull();
    });
  });

  describe("update", () => {
    it("deactivates a city: it leaves the public list, stays in the admin list, and the audit row has old and new", async () => {
      const { service } = setup();
      const admin = await createAdminUser();
      const city = await service.create({ name: `City ${randomUUID()}`, country: "Egypt" }, actorFor(admin.userId));
      createdCityIds.push(city.id);

      await service.update(city.id, { isActive: false }, actorFor(admin.userId));

      expect((await service.listActive()).map((c) => c.id)).not.toContain(city.id);
      expect((await service.listAll()).find((c) => c.id === city.id)?.isActive).toBe(false);
      const update = (await auditRowsFor(city.id)).find((row) => row.action === "city.update");
      expect(update?.oldValue).toMatchObject({ isActive: true });
      expect(update?.newValue).toMatchObject({ isActive: false });
    });

    it("rolls the change back when the audit insert fails", async () => {
      const { service, auditRepository } = setup();
      const admin = await createAdminUser();
      const city = await service.create({ name: `City ${randomUUID()}`, country: "Egypt" }, actorFor(admin.userId));
      createdCityIds.push(city.id);
      vi.spyOn(auditRepository, "create").mockRejectedValueOnce(new Error("audit write failed"));

      await expect(service.update(city.id, { isActive: false }, actorFor(admin.userId))).rejects.toThrow(
        "audit write failed",
      );

      expect((await service.listAll()).find((c) => c.id === city.id)?.isActive).toBe(true);
      expect(await auditRowsFor(city.id)).toHaveLength(1);
    });

    it("answers 409 for a rename onto another city in another case, and changes nothing", async () => {
      const { service } = setup();
      const admin = await createAdminUser();
      const tag = randomUUID();
      const taken = await service.create({ name: `Taken ${tag}`, country: "Egypt" }, actorFor(admin.userId));
      const city = await service.create({ name: `City ${tag}`, country: "Egypt" }, actorFor(admin.userId));
      createdCityIds.push(taken.id, city.id);

      await expect(
        service.update(city.id, { name: `taken ${tag}` }, actorFor(admin.userId)),
      ).rejects.toMatchObject({ statusCode: 409, code: "CITY_ALREADY_EXISTS" });

      expect((await service.listAll()).find((c) => c.id === city.id)?.name).toBe(`City ${tag}`);
    });
  });
});
