import type { Request } from "express";
import type { AuditActor } from "./audit.types.js";

// audit_log.user_agent is NOT NULL, and a client may send no User-Agent.
export const UNKNOWN_USER_AGENT = "unknown";

const userAgentOf = (req: Request): string => {
  const userAgent = req.get("user-agent")?.trim();
  return userAgent === undefined || userAgent === "" ? UNKNOWN_USER_AGENT : userAgent;
};

export const auditActorOf = (req: Request): AuditActor => {
  if (!req.auth) throw new Error("auditActorOf ran without authenticate before it");
  if (!req.ip) throw new Error("auditActorOf ran on a request with no client IP");
  return {
    userId: req.auth.userId,
    ipAddress: req.ip,
    userAgent: userAgentOf(req),
    requestId: typeof req.id === "string" ? req.id : null,
  };
};
