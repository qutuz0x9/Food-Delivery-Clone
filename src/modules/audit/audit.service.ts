import type { DbClient } from "../../prisma/db.js";
import type { AccountsService } from "../auth/index.js";
import type { AuditRepository } from "./audit.repository.js";
import type { AuditActor, AuditEntry } from "./audit.types.js";

export class AuditService {
  private readonly auditRepository: AuditRepository;
  private readonly accountsService: AccountsService;

  constructor(auditRepository: AuditRepository, accountsService: AccountsService) {
    this.auditRepository = auditRepository;
    this.accountsService = accountsService;
  }

  // Pass the caller's transaction, so the change and its audit row commit or roll back together.
  async record(actor: AuditActor, entry: AuditEntry, tx: DbClient): Promise<void> {
    const actorEmail = await this.accountsService.findEmail(actor.userId, tx);
    await this.auditRepository.create(
      {
        userId: actor.userId,
        actorEmail,
        action: entry.action,
        entityName: entry.entityName,
        entityId: entry.entityId,
        oldValue: entry.oldValue,
        newValue: entry.newValue,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
        requestId: actor.requestId,
      },
      tx,
    );
  }
}
