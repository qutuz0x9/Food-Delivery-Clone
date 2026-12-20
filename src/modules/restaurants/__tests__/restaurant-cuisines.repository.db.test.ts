import { randomUUID } from "node:crypto";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { RestaurantCuisinesRepository } from "../restaurant-cuisines.repository.js";
import { CuisineNameInUseError } from "../restaurants.errors.js";

const repository = new RestaurantCuisinesRepository(db);

const createRestaurant = async (tx: Tx): Promise<string> => {
  const userId = randomUUID();
  await tx.orm.identity.User.create({
    id: userId,
    email: `restaurant-${userId}@example.com`,
    normalizedEmail: `restaurant-${userId}@example.com`,
    passwordHash: "scrypt$salt$hash",
    phoneNumber: `+2011${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  });
  const restaurantId = randomUUID();
  await tx.orm.public.Restaurant.create({ id: restaurantId, userId, name: `Restaurant ${restaurantId}` as Varchar<150> });
  return restaurantId;
};

const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
};

afterAll(async () => {
  await db.close();
});

describe("RestaurantCuisinesRepository (database)", () => {
  describe("create", () => {
    it("saves the tag active by default, with no updatedAt", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);

        const cuisine = await repository.create(restaurantId, { name: "Grills" }, tx);

        expect(cuisine).toMatchObject({ restaurantId, name: "Grills", isActive: true, updatedAt: null });
      });
    });

    it("saves a hidden tag when isActive is false", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);

        const cuisine = await repository.create(restaurantId, { name: "Grills", isActive: false }, tx);

        expect(cuisine.isActive).toBe(false);
      });
    });

    it("lets two restaurants use the same name, and one restaurant use another case", async () => {
      await withRollback(async (tx) => {
        const first = await createRestaurant(tx);
        const second = await createRestaurant(tx);
        await repository.create(first, { name: "Grills" }, tx);

        await repository.create(second, { name: "Grills" }, tx);
        await repository.create(first, { name: "grills" }, tx);

        expect((await repository.findAllOwned(first, tx)).map((cuisine) => cuisine.name).toSorted()).toEqual(["Grills", "grills"]);
      });
    });

    it("throws CuisineNameInUseError for a name the restaurant already uses", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        await repository.create(restaurantId, { name: "Grills" }, tx);

        const error = await rejectionOf(repository.create(restaurantId, { name: "Grills" }, tx));

        expect(error).toBeInstanceOf(CuisineNameInUseError);
      });
    });
  });

  describe("findAllOwned", () => {
    it("returns only the restaurant's tags, hidden ones included, oldest first", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const first = await repository.create(restaurantId, { name: "Grills" }, tx);
        const second = await repository.create(restaurantId, { name: "Desserts", isActive: false }, tx);
        await repository.create(other, { name: "Pizza" }, tx);
        await tx.orm.public.RestaurantCategory.where({ id: first.id }).update({ createdAt: "2026-12-19 10:00:00" as never });

        const cuisines = await repository.findAllOwned(restaurantId, tx);

        expect(cuisines.map((cuisine) => cuisine.id)).toEqual([first.id, second.id]);
      });
    });
  });

  describe("updateOwned", () => {
    it("changes only the sent fields and sets updatedAt", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cuisine = await repository.create(restaurantId, { name: "Grills" }, tx);

        const updated = await repository.updateOwned(restaurantId, cuisine.id, { isActive: false }, tx);

        expect(updated).toMatchObject({ id: cuisine.id, name: "Grills", isActive: false });
        expect(updated?.updatedAt).not.toBeNull();
      });
    });

    it("keeps the same name on a rename to itself", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cuisine = await repository.create(restaurantId, { name: "Grills" }, tx);

        const updated = await repository.updateOwned(restaurantId, cuisine.id, { name: "Grills" }, tx);

        expect(updated?.name).toBe("Grills");
      });
    });

    it("returns null for another restaurant's tag and changes nothing", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const cuisine = await repository.create(owner, { name: "Grills" }, tx);

        const updated = await repository.updateOwned(other, cuisine.id, { name: "Hijacked", isActive: false }, tx);

        expect(updated).toBeNull();
        expect(await repository.findAllOwned(owner, tx)).toMatchObject([{ name: "Grills", isActive: true, updatedAt: null }]);
      });
    });

    it("throws CuisineNameInUseError when renaming to a name the restaurant already uses", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        await repository.create(restaurantId, { name: "Grills" }, tx);
        const second = await repository.create(restaurantId, { name: "Burgers" }, tx);

        const error = await rejectionOf(repository.updateOwned(restaurantId, second.id, { name: "Grills" }, tx));

        expect(error).toBeInstanceOf(CuisineNameInUseError);
      });
    });
  });

  describe("deleteOwned", () => {
    it("deletes the restaurant's own tag", async () => {
      await withRollback(async (tx) => {
        const restaurantId = await createRestaurant(tx);
        const cuisine = await repository.create(restaurantId, { name: "Grills" }, tx);

        const count = await repository.deleteOwned(restaurantId, cuisine.id, tx);

        expect(count).toBe(1);
        expect(await repository.findAllOwned(restaurantId, tx)).toEqual([]);
      });
    });

    it("answers 0 for another restaurant's tag and keeps it", async () => {
      await withRollback(async (tx) => {
        const owner = await createRestaurant(tx);
        const other = await createRestaurant(tx);
        const cuisine = await repository.create(owner, { name: "Grills" }, tx);

        const count = await repository.deleteOwned(other, cuisine.id, tx);

        expect(count).toBe(0);
        expect(await repository.findAllOwned(owner, tx)).toHaveLength(1);
      });
    });
  });
});
