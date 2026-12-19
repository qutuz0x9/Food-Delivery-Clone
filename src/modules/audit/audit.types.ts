import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "../../prisma/contract.d.js";

export type AuditValue = Scalars<Models.identity_AuditLog>["newValue"];

export interface AuditActor {
  readonly userId: string;
  readonly ipAddress: string;
  readonly userAgent: string;
  readonly requestId: string | null;
}

export interface AuditEntry {
  readonly action: string;
  readonly entityName: string;
  readonly entityId: string;
  readonly oldValue: AuditValue;
  readonly newValue: AuditValue;
}

export interface NewAuditLog extends AuditEntry {
  readonly userId: string;
  readonly actorEmail: string;
  readonly ipAddress: string;
  readonly userAgent: string;
  readonly requestId: string | null;
}
