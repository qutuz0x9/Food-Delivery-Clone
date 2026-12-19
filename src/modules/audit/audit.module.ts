import { db } from "../../prisma/db.js";
import { accountsService } from "../auth/accounts.module.js";
import { AuditRepository } from "./audit.repository.js";
import { AuditService } from "./audit.service.js";

export const auditService = new AuditService(new AuditRepository(db), accountsService);
