import { describe, expect, it, vi } from "vitest";
import type { Tx } from "../../../prisma/db.js";
import type { AccountsService } from "../../auth/index.js";
import { InvalidAccessTokenError } from "../../auth/auth.errors.js";
import type { AuditRepository } from "../audit.repository.js";
import { AuditService } from "../audit.service.js";
import type { NewAuditLog } from "../audit.types.js";

const tx = { label: "transaction client" } as unknown as Tx;

const setup = () => {
  const create = vi.fn(async (_entry: NewAuditLog, _client?: unknown): Promise<void> => undefined);
  const findEmail = vi.fn(async (_userId: string, _client?: unknown): Promise<string> => "nour.adel@example.com");
  const service = new AuditService(
    { create } as unknown as AuditRepository,
    { findEmail } as unknown as AccountsService,
  );
  return { service, create, findEmail };
};

const actor = { userId: "admin-user-1", ipAddress: "203.0.113.7", userAgent: "Mozilla/5.0", requestId: "req-1" };
const entry = {
  action: "city.update",
  entityName: "cities",
  entityId: "city-1",
  oldValue: { isActive: true },
  newValue: { isActive: false },
};

describe("AuditService", () => {
  describe("record", () => {
    it("snapshots the actor's email in the caller's transaction and inserts every field with it", async () => {
      const { service, create, findEmail } = setup();

      await service.record(actor, entry, tx);

      expect(findEmail).toHaveBeenCalledExactlyOnceWith("admin-user-1", tx);
      expect(create).toHaveBeenCalledExactlyOnceWith(
        {
          userId: "admin-user-1",
          actorEmail: "nour.adel@example.com",
          action: "city.update",
          entityName: "cities",
          entityId: "city-1",
          oldValue: { isActive: true },
          newValue: { isActive: false },
          ipAddress: "203.0.113.7",
          userAgent: "Mozilla/5.0",
          requestId: "req-1",
        },
        tx,
      );
    });

    it("writes nothing when the actor's account is gone", async () => {
      const { service, create, findEmail } = setup();
      findEmail.mockRejectedValue(new InvalidAccessTokenError());

      await expect(service.record(actor, entry, tx)).rejects.toBeInstanceOf(InvalidAccessTokenError);
      expect(create).not.toHaveBeenCalled();
    });
  });
});
