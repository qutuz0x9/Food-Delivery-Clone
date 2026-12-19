import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../../../prisma/db.js";
import { withRollback } from "../../../test/with-rollback.js";
import { AuditRepository } from "../audit.repository.js";

const repository = new AuditRepository(db);

afterAll(async () => {
  await db.close();
});

describe("AuditRepository (database)", () => {
  describe("create", () => {
    it("stores every field, with the IP as inet and the values as jsonb", async () => {
      await withRollback(async (tx) => {
        const id = randomUUID();
        const user = await tx.orm.identity.User.create({
          email: `admin-${id}@example.com`,
          normalizedEmail: `admin-${id}@example.com`,
          passwordHash: "scrypt$salt$hash",
          phoneNumber: `+2010${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
        });
        const entityId = randomUUID();

        await repository.create(
          {
            userId: user.id,
            actorEmail: user.email,
            action: "city.update",
            entityName: "cities",
            entityId,
            oldValue: { name: "Cairo", isActive: true },
            newValue: { name: "Cairo", isActive: false },
            ipAddress: "::ffff:203.0.113.7",
            userAgent: "unknown",
            requestId: null,
          },
          tx,
        );

        const row = await tx.orm.identity.AuditLog.where({ entityId }).first();
        expect(row).toMatchObject({
          userId: user.id,
          actorEmail: user.email,
          action: "city.update",
          entityName: "cities",
          oldValue: { name: "Cairo", isActive: true },
          newValue: { name: "Cairo", isActive: false },
          userAgent: "unknown",
          requestId: null,
          status: null,
        });
        expect(row?.ipAddress).toContain("203.0.113.7");
      });
    });
  });
});
