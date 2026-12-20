import { eq } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase } from "@/db";
import { agencyRequestCases, publicRequests } from "@/db/schema";
import { writeAccessLog, writeAuditLog } from "@/modules/audit/service";

export const breakGlassReadSchema = z.object({
  caseId: z.string().uuid(),
  justification: z
    .string()
    .trim()
    .min(10, "ثبت دلیل دقیق (حداقل ۱۰ کاراکتر) برای دسترسی استثنایی الزامی است.")
    .max(500),
});

/**
 * Controlled & permanently audited break-glass read for Central Admin (Article 34).
 * Always writes to BOTH `access_logs` (isBreakGlass=true) and `audit_logs`.
 */
export async function breakGlassReadCase(
  db: AppDatabase,
  params: {
    actorUserId: string;
    input: z.infer<typeof breakGlassReadSchema>;
    ipAddress?: string | null;
  }
) {
  return withDbContext(
    db,
    { userId: params.actorUserId, isCentralAdmin: true, isBreakGlass: true },
    async (tx) => {
      const [row] = await tx
        .select({
          id: agencyRequestCases.id,
          agencyId: agencyRequestCases.agencyId,
          status: agencyRequestCases.status,
          trackingCode: publicRequests.trackingCode,
          title: publicRequests.title,
          requestReceivedAt: agencyRequestCases.requestReceivedAt,
          responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        })
        .from(agencyRequestCases)
        .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
        .where(eq(agencyRequestCases.id, params.input.caseId))
        .limit(1);

      if (!row) {
        const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }

      await writeAccessLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: row.agencyId,
        resourceType: "BREAK_GLASS_CASE",
        resourceId: row.id,
        isBreakGlass: true,
        justification: params.input.justification,
        ipAddress: params.ipAddress ?? null,
      });

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: row.agencyId,
        action: "BREAK_GLASS_CASE_READ",
        entityType: "agency_request_case",
        entityId: row.id,
        reason: params.input.justification,
        ipAddress: params.ipAddress ?? null,
      });

      return row;
    }
  );
}
