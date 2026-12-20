import type { AppDatabase, DbTransaction } from "@/db";
import { accessLogs, auditLogs } from "@/db/schema";

type Executor = AppDatabase | DbTransaction;

export async function writeAuditLog(
  db: Executor,
  entry: {
    actorUserId?: string | null;
    agencyId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    reason?: string | null;
    diff?: Record<string, unknown>;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    agencyId: entry.agencyId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    reason: entry.reason ?? null,
    diffJson: entry.diff ?? {},
    ipAddress: entry.ipAddress ?? null,
  });
}

export async function writeAccessLog(
  db: Executor,
  entry: {
    actorUserId: string;
    agencyId?: string | null;
    resourceType: "DOCUMENT" | "OWNER_PHONE" | "DEED" | "BREAK_GLASS_CASE";
    resourceId: string;
    isBreakGlass?: boolean;
    justification?: string | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.insert(accessLogs).values({
    actorUserId: entry.actorUserId,
    agencyId: entry.agencyId ?? null,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    isBreakGlass: entry.isBreakGlass ?? false,
    justification: entry.justification ?? null,
    ipAddress: entry.ipAddress ?? null,
  });
}
