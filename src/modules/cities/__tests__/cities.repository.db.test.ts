import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { CityAlreadyExistsError } from "../cities.errors.js";
import { CitiesRepository } from "../cities.repository.js";

const repository = new CitiesRepository(db);

const createCity = async (tx: Tx, name: string, country: string, isActive = true): Promise<string> => {
  const city = await tx.orm.public.City.create({
    id: randomUUID(),
    name: name as Varchar<100>,
    country: country as Varchar<100>,
    isActive,
  });
  return city.id;
};

afterAll(async () => {
  await db.close();
});

describe("CitiesRepository (database)", () => {
  describe("findActive", () => {
    it("returns active cities and leaves out inactive ones", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const activeId = await createCity(tx, `Active ${tag}`, "Egypt");
        const inactiveId = await createCity(tx, `Inactive ${tag}`, "Egypt", false);

        const found = await repository.findActive(tx);
        const ids = found.map((city) => city.id);

        expect(ids).toContain(activeId);
        expect(ids).not.toContain(inactiveId);
        expect(found.every((city) => city.isActive)).toBe(true);
      });
    });

    it("sorts by name, then country", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const bEgypt = await createCity(tx, `${tag} B`, "Egypt");
        const aUsa = await createCity(tx, `${tag} A`, "USA");
        const aEgypt = await createCity(tx, `${tag} A`, "Egypt");

        const found = await repository.findActive(tx);
        const ours = found.map((city) => city.id).filter((id) => [bEgypt, aUsa, aEgypt].includes(id));

        expect(ours).toStrictEqual([aEgypt, aUsa, bEgypt]);
      });
    });
  });

  describe("isActive", () => {
    it("returns true for an active city", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx, `Active ${randomUUID()}`, "Egypt");

        expect(await repository.isActive(cityId, tx)).toBe(true);
      });
    });

    it("returns false for an inactive city", async () => {
      await withRollback(async (tx) => {
        const cityId = await createCity(tx, `Inactive ${randomUUID()}`, "Egypt", false);

        expect(await repository.isActive(cityId, tx)).toBe(false);
      });
    });

    it("returns false for an unknown city id", async () => {
      await withRollback(async (tx) => {
        expect(await repository.isActive(randomUUID(), tx)).toBe(false);
      });
    });
  });

  describe("findAll", () => {
    it("returns active and inactive cities", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const activeId = await createCity(tx, `Active ${tag}`, "Egypt");
        const inactiveId = await createCity(tx, `Inactive ${tag}`, "Egypt", false);

        const ids = (await repository.findAll(tx)).map((city) => city.id);

        expect(ids).toContain(activeId);
        expect(ids).toContain(inactiveId);
      });
    });
  });

  describe("existsWithNameAndCountry", () => {
    it("matches the name and the country without case", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createCity(tx, `City ${tag}`, "Egypt");

        expect(await repository.existsWithNameAndCountry(`CITY ${tag.toUpperCase()}`, "egypt", null, tx)).toBe(true);
      });
    });

    it("doesn't match the same name in another country", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createCity(tx, `City ${tag}`, "Egypt");

        expect(await repository.existsWithNameAndCountry(`City ${tag}`, "Sudan", null, tx)).toBe(false);
      });
    });

    it("treats % and _ as plain characters, not wildcards", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createCity(tx, `City ${tag}`, "Egypt");

        expect(await repository.existsWithNameAndCountry("City %", "Egypt", null, tx)).toBe(false);
        expect(await repository.existsWithNameAndCountry(`City ${tag.slice(0, -1)}_`, "Egypt", null, tx)).toBe(false);
      });
    });

    it("ignores the excluded city, so a city can keep its own name", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const id = await createCity(tx, `City ${tag}`, "Egypt");

        expect(await repository.existsWithNameAndCountry(`city ${tag}`, "Egypt", id, tx)).toBe(false);
      });
    });
  });

  describe("create", () => {
    it("inserts an active city with a generated id", async () => {
      await withRollback(async (tx) => {
        const name = `City ${randomUUID()}`;

        const city = await repository.create({ name, country: "Egypt" }, tx);

        expect(city).toMatchObject({ name, country: "Egypt", isActive: true });
        expect(await repository.findById(city.id, tx)).not.toBeNull();
      });
    });

    it("turns the same name and country into CityAlreadyExistsError", async () => {
      await withRollback(async (tx) => {
        const name = `City ${randomUUID()}`;
        await createCity(tx, name, "Egypt");

        await expect(repository.create({ name, country: "Egypt" }, tx)).rejects.toBeInstanceOf(CityAlreadyExistsError);
      });
    });
  });

  describe("update", () => {
    it("changes only the sent fields of that city", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        const id = await createCity(tx, `City ${tag}`, "Egypt");
        const otherId = await createCity(tx, `Other ${tag}`, "Egypt");

        await repository.update(id, { isActive: false }, tx);

        expect(await repository.findById(id, tx)).toMatchObject({ name: `City ${tag}`, isActive: false });
        expect(await repository.findById(otherId, tx)).toMatchObject({ isActive: true });
      });
    });

    it("turns a rename onto another city into CityAlreadyExistsError", async () => {
      await withRollback(async (tx) => {
        const tag = randomUUID();
        await createCity(tx, `Taken ${tag}`, "Egypt");
        const id = await createCity(tx, `City ${tag}`, "Egypt");

        await expect(repository.update(id, { name: `Taken ${tag}` }, tx)).rejects.toBeInstanceOf(CityAlreadyExistsError);
      });
    });
  });
});
