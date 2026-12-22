import { describe, expect, it, vi } from "vitest";
import type { UploadedImage } from "../../../middlewares/upload-image.js";
import type { DbClient, TransactionRunner, Tx } from "../../../prisma/db.js";
import { EmailAlreadyExistsError, InvalidCurrentPasswordError } from "../../auth/auth.errors.js";
import type { AuditActor, AuditEntry, AuditService } from "../../audit/index.js";
import type { AccountsService, UserContactChanges } from "../../auth/index.js";
import type { CitiesService } from "../../cities/index.js";
import {
  BranchCityNotAvailableError,
  RestaurantNotFoundError,
  RestaurantNotPendingError,
} from "../restaurants.errors.js";
import type { RestaurantsRepository } from "../restaurants.repository.js";
import { RestaurantsService } from "../restaurants.service.js";
import type {
  AdminRestaurantDetailRow,
  AdminRestaurantFilters,
  AdminRestaurantRow,
  BranchRow,
  BranchWithCityRow,
  NewBranch,
  NewRestaurant,
  OperatingHourRow,
  PromotionRow,
  PublicRestaurantDetailRow,
  PublicRestaurantFilters,
  PublicRestaurantSummaryRow,
  RestaurantProfileChanges,
  RestaurantRow,
  RestaurantWithUserRow,
} from "../restaurants.types.js";

const restaurantRow = {
  id: "restaurant-1",
  userId: "user-1",
  name: "Nile Grill House",
  description: null,
  logoUrl: null,
  coverImageUrl: null,
  status: "pending",
  minimumOrderAmount: "0.00",
  deliveryFee: "0.00",
  estimatedDeliveryTime: null,
  ratingAverage: "0.00",
  ratingCount: 0,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: null,
} as unknown as RestaurantRow;

const branchRow = {
  id: "branch-1",
  restaurantId: "restaurant-1",
  cityId: "city-1",
  label: "Ramses Branch",
  street: "15 Ramses St",
  building: null,
  latitude: "30.056100",
  longitude: "31.239400",
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-17 10:00:00",
  updatedAt: null,
} as unknown as BranchRow;

const restaurantWithUser = {
  ...restaurantRow,
  user: { email: "contact@nilegrill.example.com", phoneNumber: "+201234567890" },
} as RestaurantWithUserRow;

const adminUser = { email: "contact@nilegrill.example.com", phoneNumber: "+201234567890", accountStatus: "active" };

const adminRow = { ...restaurantRow, user: adminUser, branches: 2 } as unknown as AdminRestaurantRow;

const branchWithCity = { ...branchRow, city: { id: "city-1", name: "Cairo", country: "Egypt" } } as BranchWithCityRow;

const branchResponse = {
  id: "branch-1",
  label: "Ramses Branch",
  city: { id: "city-1", name: "Cairo", country: "Egypt" },
  street: "15 Ramses St",
  building: null,
  latitude: 30.0561,
  longitude: 31.2394,
  availabilityStatus: "closed",
  isActive: true,
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: null,
};

const newBranch: NewBranch = {
  label: "Ramses Branch",
  cityId: "city-1",
  street: "15 Ramses St",
  latitude: 30.0561,
  longitude: 31.2394,
};

const OLD_LOGO = "restaurants/restaurant-1/logo/old.png";

const image: UploadedImage = { body: Buffer.from("image bytes"), contentType: "image/jpeg", extension: "jpg" };

const setup = () => {
  const tx = { label: "transaction client" } as unknown as Tx;
  const db = {
    transaction: vi.fn(async (callback: (client: Tx) => Promise<unknown>) => callback(tx)),
  };
  const repository = {
    findPublicCuisineNames: vi.fn(async (): Promise<string[]> => []),
    findPublic: vi.fn(
      async (
        _filters: PublicRestaurantFilters,
        _page: { page: number; limit: number },
      ): Promise<{ rows: PublicRestaurantSummaryRow[]; totalItems: number }> => ({
        rows: [{ restaurant: restaurantRow, branches: [branchWithCity], cuisines: ["Grills"] }],
        totalItems: 25,
      }),
    ),
    findPublicById: vi.fn(
      async (_restaurantId: string): Promise<PublicRestaurantDetailRow | null> => ({
        restaurant: restaurantRow,
        branches: [
          {
            branch: branchWithCity,
            operatingHours: [
              { id: "hour-1", branchId: "branch-1", dayOfWeek: 0, opensAt: "09:00:00", closesAt: "23:00:00", isClosed: false } as unknown as OperatingHourRow,
            ],
          },
        ],
        cuisines: ["Grills"],
        activePromotions: [
          {
            id: "promo-1",
            restaurantId: "restaurant-1",
            title: "20% off",
            discountType: "percentage",
            discountValue: "20.00",
            startsAt: "2026-12-01 00:00:00",
            endsAt: "2026-12-31 23:59:59",
            isActive: true,
          } as unknown as PromotionRow,
        ],
      }),
    ),
    createRestaurant: vi.fn(async (_data: NewRestaurant, _client?: DbClient): Promise<RestaurantRow> => restaurantRow),
    createBranch: vi.fn(
      async (_restaurantId: string, _data: NewBranch, _client?: DbClient): Promise<BranchRow> => branchRow,
    ),
    findByUserId: vi.fn(
      async (_userId: string, _client?: DbClient): Promise<RestaurantWithUserRow | null> => restaurantWithUser,
    ),
    findBranches: vi.fn(
      async (_restaurantId: string, _client?: DbClient): Promise<BranchWithCityRow[]> => [branchWithCity],
    ),
    updateProfile: vi.fn(
      async (_userId: string, _changes: RestaurantProfileChanges, _client?: DbClient): Promise<void> => undefined,
    ),
    lockById: vi.fn(async (_restaurantId: string, _tx: Tx): Promise<void> => undefined),
    findLogo: vi.fn(async (_restaurantId: string, _client?: DbClient): Promise<string | null> => OLD_LOGO),
    updateLogo: vi.fn(async (_restaurantId: string, _logoKey: string, _client?: DbClient): Promise<void> => undefined),
    findForAdmin: vi.fn(
      async (
        _filters: AdminRestaurantFilters,
        _page: { page: number; limit: number },
      ): Promise<{ rows: AdminRestaurantRow[]; totalItems: number }> => ({ rows: [adminRow], totalItems: 41 }),
    ),
    setStatusIfPending: vi.fn(
      async (_restaurantId: string, _status: string, _client?: DbClient): Promise<boolean> => true,
    ),
    findSummaryForAdmin: vi.fn(
      async (_restaurantId: string, _client?: DbClient): Promise<AdminRestaurantRow | null> => adminRow,
    ),
    findByIdForAdmin: vi.fn(
      async (_restaurantId: string): Promise<AdminRestaurantDetailRow | null> =>
        ({ ...restaurantRow, user: adminUser }) as unknown as AdminRestaurantDetailRow,
    ),
  };
  const cities = { isActive: vi.fn(async (_cityId: string): Promise<boolean> => true) };
  const audit = {
    record: vi.fn(async (_actor: AuditActor, _entry: AuditEntry, _tx: unknown): Promise<void> => undefined),
  };
  const accounts = {
    verifyPassword: vi.fn(async (_userId: string, _password: string): Promise<void> => undefined),
    updateContact: vi.fn(
      async (_userId: string, _changes: UserContactChanges, _client?: DbClient): Promise<void> => undefined,
    ),
  };
  const files = {
    put: vi.fn(async (_key: string, _body: Buffer, _contentType: string): Promise<void> => undefined),
    delete: vi.fn(async (_key: string): Promise<void> => undefined),
  };
  const service = new RestaurantsService(
    db as unknown as TransactionRunner,
    repository as unknown as RestaurantsRepository,
    cities as unknown as CitiesService,
    accounts as unknown as AccountsService,
    audit as unknown as AuditService,
    files,
  );
  return { service, tx, db, repository, cities, accounts, audit, files };
};

describe("RestaurantsService", () => {
  describe("replaceLogo", () => {
    it("stores the file, saves its key, then deletes the old file, and answers the full URL", async () => {
      const { service, tx, repository, files } = setup();

      const logoUrl = await service.replaceLogo("user-1", image);

      const newKey = files.put.mock.calls[0]?.[0] ?? "";
      expect(newKey).toMatch(/^restaurants\/restaurant-1\/logo\/[0-9a-f-]{36}\.jpg$/);
      expect(files.put).toHaveBeenCalledExactlyOnceWith(newKey, image.body, "image/jpeg");
      expect(repository.lockById).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
      expect(repository.findLogo).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
      expect(repository.updateLogo).toHaveBeenCalledExactlyOnceWith("restaurant-1", newKey, tx);
      expect(files.delete).toHaveBeenCalledExactlyOnceWith(OLD_LOGO);
      expect(logoUrl).toMatch(/^https?:\/\//);
      expect(logoUrl.endsWith(`/${newKey}`)).toBe(true);
    });

    it("runs the steps in the safe order, with no file work inside the transaction", async () => {
      const { service, db, repository, files } = setup();
      const steps: string[] = [];
      files.put.mockImplementation(async () => void steps.push("store new file"));
      files.delete.mockImplementation(async () => void steps.push("delete old file"));
      repository.lockById.mockImplementation(async () => void steps.push("lock"));
      repository.findLogo.mockImplementation(async () => {
        steps.push("read old key");
        return OLD_LOGO;
      });
      repository.updateLogo.mockImplementation(async () => void steps.push("save new key"));
      db.transaction.mockImplementation(async (callback) => {
        steps.push("begin");
        const result = await callback({} as Tx);
        steps.push("commit");
        return result;
      });

      await service.replaceLogo("user-1", image);

      expect(steps).toStrictEqual([
        "store new file", "begin", "lock", "read old key", "save new key", "commit", "delete old file",
      ]);
    });

    it("throws RestaurantNotFoundError and stores nothing when the caller has no restaurant", async () => {
      const { service, repository, files } = setup();
      repository.findByUserId.mockResolvedValueOnce(null);

      await expect(service.replaceLogo("user-1", image)).rejects.toThrow(RestaurantNotFoundError);

      expect(files.put).not.toHaveBeenCalled();
    });

    it("never touches the row or the old file when storing the new file fails", async () => {
      const { service, db, files } = setup();
      files.put.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.replaceLogo("user-1", image)).rejects.toThrow("storage down");

      expect(db.transaction).not.toHaveBeenCalled();
      expect(files.delete).not.toHaveBeenCalled();
    });

    it("deletes the new file and keeps the old one when saving the key fails", async () => {
      const { service, repository, files } = setup();
      repository.updateLogo.mockRejectedValueOnce(new Error("database down"));

      await expect(service.replaceLogo("user-1", image)).rejects.toThrow("database down");

      expect(files.delete).toHaveBeenCalledExactlyOnceWith(files.put.mock.calls[0]?.[0]);
    });

    it("reports the database error, not the cleanup error, when both fail", async () => {
      const { service, repository, files } = setup();
      repository.updateLogo.mockRejectedValueOnce(new Error("database down"));
      files.delete.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.replaceLogo("user-1", image)).rejects.toThrow("database down");
    });

    it("still answers the new URL when the old file can't be deleted", async () => {
      const { service, files } = setup();
      files.delete.mockRejectedValueOnce(new Error("storage down"));

      await expect(service.replaceLogo("user-1", image)).resolves.toContain("restaurants/restaurant-1/logo/");
    });

    it.each([
      ["the restaurant had no logo", null],
      ["the old logo is a full URL outside our storage", "https://images.example.com/logo.png"],
    ])("deletes nothing when %s", async (_name, oldLogo) => {
      const { service, repository, files } = setup();
      repository.findLogo.mockResolvedValueOnce(oldLogo);

      await service.replaceLogo("user-1", image);

      expect(files.delete).not.toHaveBeenCalled();
    });
  });

  describe("listPublicCuisines", () => {
    it("returns the names in the repository's order", async () => {
      const { service, repository } = setup();
      repository.findPublicCuisineNames.mockResolvedValue(["Burgers", "Desserts", "Grills"]);

      await expect(service.listPublicCuisines()).resolves.toStrictEqual(["Burgers", "Desserts", "Grills"]);
      expect(repository.findPublicCuisineNames).toHaveBeenCalledOnce();
    });

    it("returns an empty list when no visible restaurant has a tag", async () => {
      const { service } = setup();

      await expect(service.listPublicCuisines()).resolves.toStrictEqual([]);
    });
  });

  describe("assertBranchCityAvailable", () => {
    it("resolves when the city is active", async () => {
      const { service, cities } = setup();

      await expect(service.assertBranchCityAvailable("city-1")).resolves.toBeUndefined();
      expect(cities.isActive).toHaveBeenCalledExactlyOnceWith("city-1");
    });

    it("throws BranchCityNotAvailableError on branch.cityId when the city is unknown or inactive", async () => {
      const { service, cities } = setup();
      cities.isActive.mockResolvedValue(false);

      const error: unknown = await service.assertBranchCityAvailable("city-1").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BranchCityNotAvailableError);
      expect(error).toMatchObject({ statusCode: 400, fields: { "branch.cityId": "City not found or not active" } });
    });
  });

  describe("createProfile", () => {
    it("creates the restaurant, then its branch, both with the transaction client, and returns them", async () => {
      const { service, tx, repository } = setup();

      const result = await service.createProfile(
        { userId: "user-1", name: "Nile Grill House", description: null, branch: newBranch },
        tx,
      );

      expect(result).toStrictEqual({
        restaurant: {
          id: "restaurant-1",
          name: "Nile Grill House",
          email: "contact@nilegrill.example.com",
          phoneNumber: "+201234567890",
          status: "pending",
          createdAt: "2026-12-17T10:00:00.000Z",
        },
        branch: branchResponse,
      });
      expect(repository.createRestaurant).toHaveBeenCalledExactlyOnceWith(
        { userId: "user-1", name: "Nile Grill House", description: null },
        tx,
      );
      expect(repository.createBranch).toHaveBeenCalledExactlyOnceWith("restaurant-1", newBranch, tx);
      expect(repository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", tx);
      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
    });

    it("rethrows a failed branch write, so the caller's transaction rolls back", async () => {
      const { service, tx, repository } = setup();
      const failure = new Error("branch write failed");
      repository.createBranch.mockRejectedValue(failure);

      await expect(
        service.createProfile({ userId: "user-1", name: "Nile Grill House", branch: newBranch }, tx),
      ).rejects.toBe(failure);
      expect(repository.findByUserId).not.toHaveBeenCalled();
    });

    it("fails with a plain (500) error when the new restaurant can't be read back", async () => {
      const { service, tx, repository } = setup();
      repository.findBranches.mockResolvedValue([]);

      await expect(
        service.createProfile({ userId: "user-1", name: "Nile Grill House", branch: newBranch }, tx),
      ).rejects.toThrow("was created but could not be read back");
    });
  });

  describe("findProfileByUserId", () => {
    it("returns the profile with every branch", async () => {
      const { service, repository } = setup();

      const profile = await service.findProfileByUserId("user-1");

      expect(profile?.branches).toStrictEqual([branchResponse]);
      expect(profile?.email).toBe("contact@nilegrill.example.com");
      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1", undefined);
    });

    it("returns null and reads no branches when the user has no restaurant or is soft-deleted", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.findProfileByUserId("user-1")).resolves.toBeNull();
      expect(repository.findBranches).not.toHaveBeenCalled();
    });

    it("returns null and reads no branches when the restaurant comes back without its user", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue({ ...restaurantRow, user: null } as RestaurantWithUserRow);

      await expect(service.findProfileByUserId("user-1")).resolves.toBeNull();
      expect(repository.findBranches).not.toHaveBeenCalled();
    });
  });

  describe("getProfile", () => {
    it("returns the caller's profile", async () => {
      const { service, repository } = setup();

      const profile = await service.getProfile("user-1");

      expect(profile.id).toBe("restaurant-1");
      expect(repository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1", undefined);
    });

    it("throws RestaurantNotFoundError when the caller has no restaurant profile", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.getProfile("user-1")).rejects.toBeInstanceOf(RestaurantNotFoundError);
    });
  });

  describe("requireIdByUserId", () => {
    it("returns the id of the caller's restaurant", async () => {
      const { service, repository } = setup();

      const id = await service.requireIdByUserId("user-1");

      expect(id).toBe("restaurant-1");
      expect(repository.findByUserId).toHaveBeenCalledExactlyOnceWith("user-1");
    });

    it("throws RestaurantNotFoundError when the caller has no restaurant profile", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.requireIdByUserId("user-1")).rejects.toBeInstanceOf(RestaurantNotFoundError);
    });
  });

  describe("updateProfile", () => {
    it("writes only the sent profile fields with the transaction client and returns the profile read back in it", async () => {
      const { service, tx, db, repository, accounts } = setup();

      const result = await service.updateProfile("user-1", {
        name: "Nile Grill",
        description: null,
        minimumOrderAmount: 120.5,
        deliveryFee: 0,
        estimatedDeliveryTime: 40,
      });

      expect(result.id).toBe("restaurant-1");
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(repository.updateProfile).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { name: "Nile Grill", description: null, minimumOrderAmount: 120.5, deliveryFee: 0, estimatedDeliveryTime: 40 },
        tx,
      );
      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
      expect(accounts.verifyPassword).not.toHaveBeenCalled();
      expect(accounts.updateContact).not.toHaveBeenCalled();
    });

    it("checks the current password, then changes the phone with the transaction client and clears its verified time", async () => {
      const { service, tx, repository, accounts } = setup();

      await service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "Secret123!" });

      expect(accounts.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "Secret123!");
      expect(accounts.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { phoneNumber: "+201009876543", phoneVerifiedAt: null },
        tx,
      );
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("checks the current password, then changes the email with its normalized form and clears its verified time", async () => {
      const { service, tx, accounts } = setup();

      await service.updateProfile("user-1", { email: "New@NileGrill.example.com", currentPassword: "Secret123!" });

      expect(accounts.verifyPassword).toHaveBeenCalledExactlyOnceWith("user-1", "Secret123!");
      expect(accounts.updateContact).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        { email: "New@NileGrill.example.com", normalizedEmail: "new@nilegrill.example.com", emailVerifiedAt: null },
        tx,
      );
    });

    it("changes nothing on the account when the email differs only in case or the phone is the same", async () => {
      const { service, accounts } = setup();

      await service.updateProfile("user-1", {
        email: "CONTACT@nilegrill.example.com",
        phoneNumber: "+201234567890",
        currentPassword: "Secret123!",
      });

      expect(accounts.verifyPassword).toHaveBeenCalledOnce();
      expect(accounts.updateContact).not.toHaveBeenCalled();
    });

    it("throws InvalidCurrentPasswordError and opens no transaction when the current password is wrong", async () => {
      const { service, db, accounts, repository } = setup();
      accounts.verifyPassword.mockRejectedValue(new InvalidCurrentPasswordError());

      await expect(
        service.updateProfile("user-1", { phoneNumber: "+201009876543", currentPassword: "wrong" }),
      ).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(accounts.updateContact).not.toHaveBeenCalled();
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("rethrows a taken email from the contact write, so the transaction rolls back before the profile write", async () => {
      const { service, accounts, repository } = setup();
      accounts.updateContact.mockRejectedValue(new EmailAlreadyExistsError());

      await expect(
        service.updateProfile("user-1", { email: "taken@example.com", name: "New", currentPassword: "Secret123!" }),
      ).rejects.toBeInstanceOf(EmailAlreadyExistsError);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError and writes nothing when the caller has no restaurant profile", async () => {
      const { service, db, repository } = setup();
      repository.findByUserId.mockResolvedValue(null);

      await expect(service.updateProfile("user-1", { name: "New" })).rejects.toBeInstanceOf(RestaurantNotFoundError);
      expect(db.transaction).not.toHaveBeenCalled();
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError inside the transaction when the profile is gone after the write, so it rolls back", async () => {
      const { service, repository } = setup();
      repository.findByUserId.mockResolvedValueOnce(restaurantWithUser).mockResolvedValueOnce(null);

      await expect(service.updateProfile("user-1", { name: "New" })).rejects.toBeInstanceOf(RestaurantNotFoundError);
      expect(repository.updateProfile).toHaveBeenCalledOnce();
    });
  });

  describe("listForAdmin", () => {
    it("passes the filters and the page apart, maps each row and builds the pagination", async () => {
      const { service, repository } = setup();

      const result = await service.listForAdmin({ page: 3, limit: 20, status: "pending", search: "nile" });

      expect(repository.findForAdmin).toHaveBeenCalledExactlyOnceWith(
        { status: "pending", search: "nile" },
        { page: 3, limit: 20 },
      );
      expect(result).toStrictEqual({
        items: [
          {
            id: "restaurant-1",
            userId: "user-1",
            name: "Nile Grill House",
            email: "contact@nilegrill.example.com",
            phoneNumber: "+201234567890",
            status: "pending",
            accountStatus: "active",
            branchCount: 2,
            ratingAverage: 0,
            ratingCount: 0,
            createdAt: "2026-12-17T10:00:00.000Z",
          },
        ],
        pagination: { page: 3, limit: 20, totalItems: 41, totalPages: 3 },
      });
    });

    it("returns an empty page with the real total past the end", async () => {
      const { service, repository } = setup();
      repository.findForAdmin.mockResolvedValue({ rows: [], totalItems: 5 });

      expect(await service.listForAdmin({ page: 9, limit: 20 })).toStrictEqual({
        items: [],
        pagination: { page: 9, limit: 20, totalItems: 5, totalPages: 1 },
      });
    });
  });

  describe("getForAdmin", () => {
    it("returns the restaurant with every branch and the owner's account status", async () => {
      const { service, repository } = setup();

      const result = await service.getForAdmin("restaurant-1");

      expect(repository.findBranches).toHaveBeenCalledExactlyOnceWith("restaurant-1");
      expect(result).toMatchObject({ id: "restaurant-1", accountStatus: "active", branchCount: 1 });
      expect(result.branches).toStrictEqual([branchResponse]);
    });

    it("throws RestaurantNotFoundError when the restaurant comes without its user", async () => {
      const { service, repository } = setup();
      repository.findByIdForAdmin.mockResolvedValue({ ...restaurantRow, user: null } as unknown as AdminRestaurantDetailRow);

      await expect(service.getForAdmin("restaurant-1")).rejects.toBeInstanceOf(RestaurantNotFoundError);
      expect(repository.findBranches).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError and reads no branches for an unknown or deleted restaurant", async () => {
      const { service, repository } = setup();
      repository.findByIdForAdmin.mockResolvedValue(null);

      await expect(service.getForAdmin("restaurant-9")).rejects.toBeInstanceOf(RestaurantNotFoundError);
      expect(repository.findBranches).not.toHaveBeenCalled();
    });
  });

  describe("decideRegistration", () => {
    const actor: AuditActor = { userId: "admin-1", ipAddress: "203.0.113.7", userAgent: "unknown", requestId: "req-1" };

    it.each([
      ["approve", "approved", "restaurant.approve"],
      ["reject", "rejected", "restaurant.reject"],
    ] as const)("%s: changes a pending restaurant, audits pending → %s in the transaction, returns the summary", async (decision, status, action) => {
      const { service, tx, db, repository, audit } = setup();
      repository.findSummaryForAdmin.mockResolvedValue({ ...adminRow, status } as AdminRestaurantRow);

      const result = await service.decideRegistration("restaurant-1", decision, actor);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(repository.setStatusIfPending).toHaveBeenCalledExactlyOnceWith("restaurant-1", status, tx);
      expect(audit.record).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
          action,
          entityName: "restaurants",
          entityId: "restaurant-1",
          oldValue: { status: "pending" },
          newValue: { status },
        },
        tx,
      );
      expect(repository.findSummaryForAdmin).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
      expect(result).toMatchObject({ id: "restaurant-1", status, accountStatus: "active", branchCount: 2 });
    });

    it("writes the audit row only after the status changed", async () => {
      const { service, repository, audit } = setup();

      await service.decideRegistration("restaurant-1", "approve", actor);

      expect(repository.setStatusIfPending.mock.invocationCallOrder[0]).toBeLessThan(
        audit.record.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("throws RestaurantNotPendingError and writes no audit row when the restaurant exists but isn't pending", async () => {
      const { service, tx, repository, audit } = setup();
      repository.setStatusIfPending.mockResolvedValue(false);

      await expect(service.decideRegistration("restaurant-1", "approve", actor)).rejects.toBeInstanceOf(
        RestaurantNotPendingError,
      );
      expect(repository.findSummaryForAdmin).toHaveBeenCalledExactlyOnceWith("restaurant-1", tx);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("throws RestaurantNotFoundError and writes no audit row for an unknown or deleted restaurant", async () => {
      const { service, repository, audit } = setup();
      repository.setStatusIfPending.mockResolvedValue(false);
      repository.findSummaryForAdmin.mockResolvedValue(null);

      await expect(service.decideRegistration("restaurant-9", "reject", actor)).rejects.toBeInstanceOf(
        RestaurantNotFoundError,
      );
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe("listPublic", () => {
    it("passes filters and paging to the repository and maps summaries with pagination", async () => {
      const { service, repository } = setup();

      const result = await service.listPublic({
        cityId: "city-1",
        cuisine: "Grills",
        availabilityStatus: "open",
        minRating: 4,
        maxDeliveryFee: 30,
        search: "nile",
        sort: "name_asc",
        page: 2,
        limit: 10,
      });

      expect(repository.findPublic).toHaveBeenCalledExactlyOnceWith(
        {
          cityId: "city-1",
          cuisine: "Grills",
          availabilityStatus: "open",
          minRating: 4,
          maxDeliveryFee: 30,
          search: "nile",
          sort: "name_asc",
        },
        { page: 2, limit: 10 },
      );
      expect(result).toStrictEqual({
        items: [
          {
            id: "restaurant-1",
            name: "Nile Grill House",
            description: null,
            logoUrl: null,
            coverImageUrl: null,
            minimumOrderAmount: 0,
            deliveryFee: 0,
            estimatedDeliveryTime: null,
            ratingAverage: 0,
            ratingCount: 0,
            cuisines: ["Grills"],
            branches: [
              {
                id: "branch-1",
                label: "Ramses Branch",
                city: { id: "city-1", name: "Cairo", country: "Egypt" },
                street: "15 Ramses St",
                building: null,
                latitude: 30.0561,
                longitude: 31.2394,
                availabilityStatus: "closed",
              },
            ],
          },
        ],
        pagination: { page: 2, limit: 10, totalItems: 25, totalPages: 3 },
      });
    });

    it("returns an empty page when no restaurants match", async () => {
      const { service, repository } = setup();
      repository.findPublic.mockResolvedValueOnce({ rows: [], totalItems: 0 });

      const result = await service.listPublic({ sort: "rating_desc", page: 1, limit: 20 });

      expect(result).toStrictEqual({
        items: [],
        pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      });
    });
  });

  describe("getPublicById", () => {
    it("returns the mapped public restaurant detail", async () => {
      const { service, repository } = setup();

      const result = await service.getPublicById("restaurant-1");

      expect(repository.findPublicById).toHaveBeenCalledExactlyOnceWith("restaurant-1");
      expect(result).toStrictEqual({
        id: "restaurant-1",
        name: "Nile Grill House",
        description: null,
        logoUrl: null,
        coverImageUrl: null,
        minimumOrderAmount: 0,
        deliveryFee: 0,
        estimatedDeliveryTime: null,
        ratingAverage: 0,
        ratingCount: 0,
        cuisines: ["Grills"],
        branches: [
          {
            id: "branch-1",
            label: "Ramses Branch",
            city: { id: "city-1", name: "Cairo", country: "Egypt" },
            street: "15 Ramses St",
            building: null,
            latitude: 30.0561,
            longitude: 31.2394,
            availabilityStatus: "closed",
            operatingHours: [{ dayOfWeek: 0, opensAt: "09:00", closesAt: "23:00", isClosed: false }],
          },
        ],
        activePromotions: [
          {
            id: "promo-1",
            title: "20% off",
            discountType: "percentage",
            discountValue: 20,
            startsAt: "2026-12-01T00:00:00.000Z",
            endsAt: "2026-12-31T23:59:59.000Z",
          },
        ],
        createdAt: "2026-12-17T10:00:00.000Z",
      });
    });

    it("throws RestaurantNotFoundError when the repository returns null", async () => {
      const { service, repository } = setup();
      repository.findPublicById.mockResolvedValueOnce(null);

      await expect(service.getPublicById("missing-id")).rejects.toBeInstanceOf(RestaurantNotFoundError);
    });
  });
});
