import { and, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyRequestCases,
  assignments,
  notifications,
  publicRequests,
  smsMessages,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { getSmsProvider } from "@/modules/sms/factory";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

const JOB_ADVISORY_LOCK_ID = 72409155;

export type JobRunSummary = {
  skippedLocked: boolean;
  slaExpiredCount: number;
  reminderSentCount: number;
  handlingExpiredCount: number;
  smsPolledCount: number;
};

/**
 * Idempotent 1-minute scheduled jobs (SLA expiry, 24h reminders, handling expiry, SMS delivery polling).
 * Guarded by PostgreSQL advisory lock so overlapping timer ticks never double-process.
 */
export async function runScheduledJobs(
  db: AppDatabase,
  options?: { now?: Date; smsProvider?: SmsProvider }
): Promise<JobRunSummary> {
  const now = options?.now ?? new Date();
  const provider = options?.smsProvider ?? getSmsProvider();

  const lockRes = await db.execute<{ locked: boolean }>(
    sql`SELECT pg_try_advisory_lock(${JOB_ADVISORY_LOCK_ID}) AS locked`
  );
  if (!lockRes[0]?.locked) {
    return {
      skippedLocked: true,
      slaExpiredCount: 0,
      reminderSentCount: 0,
      handlingExpiredCount: 0,
      smsPolledCount: 0,
    };
  }

  let slaExpiredCount = 0;
  let reminderSentCount = 0;
  let handlingExpiredCount = 0;
  let smsPolledCount = 0;

  try {
    // 1. Timer A expiry: PENDING_OFFICE_RESPONSE past 24h SLA -> NO_RESPONSE (NO auto-transfer!)
    const expiredSlaCases = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .update(agencyRequestCases)
        .set({
          status: "NO_RESPONSE",
          officeResponseStatus: "NO_RESPONSE",
          operationalAccessRevokedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(agencyRequestCases.status, "PENDING_OFFICE_RESPONSE"),
            lte(agencyRequestCases.responseDeadlineAt, now)
          )
        )
        .returning();
    });

    for (const c of expiredSlaCases) {
      slaExpiredCount += 1;
      const [cust] = await db
        .select({ phone: users.phone })
        .from(users)
        .where(eq(users.id, c.customerUserId))
        .limit(1);
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);
      const [agency] = await db
        .select({ nameFa: agencies.nameFa })
        .from(agencies)
        .where(eq(agencies.id, c.agencyId))
        .limit(1);

      await writeAuditLog(db, {
        agencyId: c.agencyId,
        action: "CASE_SLA_EXPIRED_NO_RESPONSE",
        entityType: "agency_request_case",
        entityId: c.id,
      });

      await db.insert(notifications).values({
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_NO_RESPONSE",
        titleFa: "عدم پاسخ دفتر در مهلت ۲۴ ساعته",
        bodyFa: `دفتر ${agency?.nameFa ?? ""} در مهلت ۲۴ ساعته به پرونده ${req?.trackingCode ?? ""} پاسخ نداد. می‌توانید دفتر دیگری انتخاب کنید.`,
      });

      if (cust?.phone && req && agency) {
        await sendSystemPatternSms(db, {
          eventCode: "CASE_NO_RESPONSE",
          to: cust.phone,
          variables: [req.trackingCode, agency.nameFa],
          recipientUserId: c.customerUserId,
          agencyId: c.agencyId,
          dedupKey: `NO_RESPONSE:${c.id}`,
          provider,
        });
      }
    }

    // 2. Timer B 24h pre-expiry reminder (fires ONCE per active period via reminderSentAt)
    const reminderThreshold = new Date(now.getTime() + 24 * 3_600_000);
    const dueReminders = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .update(agencyRequestCases)
        .set({ reminderSentAt: now, updatedAt: now })
        .where(
          and(
            eq(agencyRequestCases.status, "ACTIVE_HANDLING"),
            isNull(agencyRequestCases.reminderSentAt),
            isNotNull(agencyRequestCases.handlingExpiresAt),
            lte(agencyRequestCases.handlingExpiresAt, reminderThreshold)
          )
        )
        .returning();
    });

    for (const c of dueReminders) {
      reminderSentCount += 1;
      const [cust] = await db
        .select({ phone: users.phone })
        .from(users)
        .where(eq(users.id, c.customerUserId))
        .limit(1);
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);

      if (cust?.phone && req) {
        await sendSystemPatternSms(db, {
          eventCode: "CASE_EXPIRING_SOON",
          to: cust.phone,
          variables: [req.trackingCode],
          recipientUserId: c.customerUserId,
          agencyId: c.agencyId,
          dedupKey: `EXPIRING_SOON:${c.id}:${c.handlingExpiresAt?.toISOString() ?? ""}`,
          provider,
        });
      }
    }

    // 3. Timer B expiry -> EXPIRED (revokes office operational access & preserves history)
    const expiredHandling = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      const updated = await tx
        .update(agencyRequestCases)
        .set({
          status: "EXPIRED",
          operationalAccessRevokedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(agencyRequestCases.status, "ACTIVE_HANDLING"),
            isNotNull(agencyRequestCases.handlingExpiresAt),
            lte(agencyRequestCases.handlingExpiresAt, now)
          )
        )
        .returning();

      for (const c of updated) {
        await tx
          .update(assignments)
          .set({ isActive: false, endedAt: now })
          .where(and(eq(assignments.caseId, c.id), eq(assignments.isActive, true)));
      }
      return updated;
    });

    for (const c of expiredHandling) {
      handlingExpiredCount += 1;
      const [cust] = await db
        .select({ phone: users.phone })
        .from(users)
        .where(eq(users.id, c.customerUserId))
        .limit(1);
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);

      await writeAuditLog(db, {
        agencyId: c.agencyId,
        action: "CASE_HANDLING_EXPIRED",
        entityType: "agency_request_case",
        entityId: c.id,
      });

      if (cust?.phone && req) {
        await sendSystemPatternSms(db, {
          eventCode: "CASE_EXPIRED",
          to: cust.phone,
          variables: [req.trackingCode],
          recipientUserId: c.customerUserId,
          agencyId: c.agencyId,
          dedupKey: `EXPIRED:${c.id}:${c.handlingExpiresAt?.toISOString() ?? ""}`,
          provider,
        });
      }
    }

    // 4. Poll Melipayamak delivery receipts for SENT messages
    const pendingSms = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .select({ id: smsMessages.id, providerRecId: smsMessages.providerRecId })
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.status, "SENT"),
            isNotNull(smsMessages.providerRecId)
          )
        )
        .limit(50);
    });

    for (const msg of pendingSms) {
      if (!msg.providerRecId) continue;
      smsPolledCount += 1;
      const del = await provider.getDelivery(msg.providerRecId).catch(() => null);
      if (!del) continue;
      if (del.delivered || del.failed) {
        await withDbContext(db, { isSystemJob: true }, async (tx) => {
          await tx
            .update(smsMessages)
            .set({
              status: del.delivered ? "DELIVERED" : "FAILED",
              providerStatusCode: del.rawStatusCode,
              deliveredAt: del.delivered ? now : null,
            })
            .where(eq(smsMessages.id, msg.id));
        });
      }
    }

    return {
      skippedLocked: false,
      slaExpiredCount,
      reminderSentCount,
      handlingExpiredCount,
      smsPolledCount,
    };
  } finally {
    await db.execute(sql`SELECT pg_advisory_unlock(${JOB_ADVISORY_LOCK_ID})`);
  }
}
