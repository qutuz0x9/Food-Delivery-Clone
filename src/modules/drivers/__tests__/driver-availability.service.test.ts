import { afterEach, describe, expect, it, vi } from "vitest";
import { DriverAvailabilityService } from "../driver-availability.service.js";
import type { DriverLocationsRepository } from "../driver-locations.repository.js";
import { DriverBusyError, DriverNotActiveError, DriverNotFoundError, DriverOfflineError } from "../drivers.errors.js";
import type { DriversRepository } from "../drivers.repository.js";
import type { DriverAvailabilityRow, NewDriverLocation } from "../drivers.types.js";
import type { UpdateAvailabilityInput } from "../drivers.validation.js";

const USER_ID = "user-1";
const DRIVER_ID = "driver-1";
const position = { latitude: 30.0561, longitude: 31.2394 };

const driverRow = (overrides: Partial<DriverAvailabilityRow> = {}): DriverAvailabilityRow => ({
  id: DRIVER_ID,
  status: "active",
  availabilityStatus: "available",
  ...overrides,
});

const setup = ({ current = driverRow(), changed = true }: { current?: DriverAvailabilityRow | null; changed?: boolean } = {}) => {
  const findAvailability = vi.fn(async (_userId: string) => current);
  const setAvailabilityIfAllowed = vi.fn(
    async (_userId: string, _status: UpdateAvailabilityInput["availabilityStatus"]) => changed,
  );
  const create = vi.fn(async (_driverId: string, _location: NewDriverLocation) => undefined);
  const service = new DriverAvailabilityService(
    { findAvailability, setAvailabilityIfAllowed } as unknown as DriversRepository,
    { create } as unknown as DriverLocationsRepository,
  );
  return { service, setAvailabilityIfAllowed, create };
};

describe("DriverAvailabilityService", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getAvailability", () => {
    it("returns both statuses and nothing else", async () => {
      const { service } = setup();

      expect(await service.getAvailability(USER_ID)).toStrictEqual({ status: "active", availabilityStatus: "available" });
    });

    it("throws DriverNotFoundError without a driver profile", async () => {
      const { service } = setup({ current: null });

      await expect(service.getAvailability(USER_ID)).rejects.toThrow(DriverNotFoundError);
    });
  });

  describe("setAvailability", () => {
    it("saves the new availability and returns both statuses", async () => {
      const { service, setAvailabilityIfAllowed } = setup({ current: driverRow({ availabilityStatus: "on_break" }) });

      const availability = await service.setAvailability(USER_ID, { availabilityStatus: "on_break" });

      expect(setAvailabilityIfAllowed).toHaveBeenCalledExactlyOnceWith(USER_ID, "on_break");
      expect(availability).toStrictEqual({ status: "active", availabilityStatus: "on_break" });
    });

    it.each([
      ["pending", "available"],
      ["pending", "offline"],
      ["inactive", "available"],
      ["inactive", "on_break"],
    ] as const)("throws DriverNotActiveError when a %s driver asks for %s", async (status, next) => {
      const { service } = setup({ current: driverRow({ status, availabilityStatus: "offline" }), changed: false });

      await expect(service.setAvailability(USER_ID, { availabilityStatus: next })).rejects.toThrow(DriverNotActiveError);
    });

    it.each(["available", "offline", "on_break"] as const)("throws DriverBusyError when a busy driver asks for %s", async (next) => {
      const { service } = setup({ current: driverRow({ availabilityStatus: "busy" }), changed: false });

      await expect(service.setAvailability(USER_ID, { availabilityStatus: next })).rejects.toThrow(DriverBusyError);
    });

    it("throws DriverNotFoundError without a driver profile", async () => {
      const { service } = setup({ current: null, changed: false });

      await expect(service.setAvailability(USER_ID, { availabilityStatus: "offline" })).rejects.toThrow(DriverNotFoundError);
    });
  });

  describe("recordLocation", () => {
    it.each(["available", "busy", "on_break"] as const)("saves the position of a driver who is %s", async (availabilityStatus) => {
      const { service, create } = setup({ current: driverRow({ availabilityStatus }) });
      const recordedAt = "2026-12-31T10:00:00.000Z";

      expect(await service.recordLocation(USER_ID, { ...position, speed: 32.5, recordedAt })).toBe(recordedAt);
      expect(create).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, { ...position, speed: 32.5, recordedAt });
    });

    it("still saves the position of a driver who was deactivated during a delivery", async () => {
      const { service, create } = setup({ current: driverRow({ status: "inactive", availabilityStatus: "busy" }) });

      await service.recordLocation(USER_ID, position);

      expect(create).toHaveBeenCalledOnce();
    });

    it("uses the server time when the app sends none", async () => {
      vi.useFakeTimers({ now: new Date("2026-12-31T10:00:00Z") });
      const { service, create } = setup();

      const recordedAt = await service.recordLocation(USER_ID, position);

      expect(recordedAt).toBe("2026-12-31T10:00:00.000Z");
      expect(create).toHaveBeenCalledExactlyOnceWith(DRIVER_ID, { ...position, recordedAt });
    });

    it.each([
      ["pending", driverRow({ status: "pending" }), DriverNotActiveError],
      ["inactive", driverRow({ status: "inactive" }), DriverNotActiveError],
      ["offline", driverRow({ availabilityStatus: "offline" }), DriverOfflineError],
      ["missing", null, DriverNotFoundError],
    ])("saves nothing for a driver who is %s", async (_case, current, expected) => {
      const { service, create } = setup({ current });

      await expect(service.recordLocation(USER_ID, position)).rejects.toThrow(expected);
      expect(create).not.toHaveBeenCalled();
    });
  });
});
