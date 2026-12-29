import { and, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyRequestCases,
  agencySettings,
  assignments,
  publicRequests,
  reviewActions,
  smsMessages,
  systemSettings,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { createNotification } from "@/modules/notifications/service";
import { getSmsProvider } from "@/modules/sms/factory";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

const JOB_ADVISORY_LOCK_ID = 72409155;

export type JobRunSummary = {
  skippedLocked: boolean;
  preSlaWarnedCount: number;
  slaExpiredCount: number;
  reminderSentCount: number;
  handlingExpiredCount: number;
  approvalRemindedCount: number;
  approvalExpiredCount: number;
  revisionRemindedCount: number;
  revisionExpiredCount: number;
  smsPolledCount: number;
  smsRetriedCount: number;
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
      preSlaWarnedCount: 0,
      slaExpiredCount: 0,
      reminderSentCount: 0,
      handlingExpiredCount: 0,
      approvalRemindedCount: 0,
      approvalExpiredCount: 0,
      revisionRemindedCount: 0,
      revisionExpiredCount: 0,
      smsPolledCount: 0,
      smsRetriedCount: 0,
    };
  }

  let preSlaWarnedCount = 0;
  let slaExpiredCount = 0;
  let reminderSentCount = 0;
  let handlingExpiredCount = 0;
  let approvalRemindedCount = 0;
  let approvalExpiredCount = 0;
  let revisionRemindedCount = 0;
  let revisionExpiredCount = 0;
  let smsPolledCount = 0;
  let smsRetriedCount = 0;

  try {
    // Load configurable notification timing & retry policy from Central Admin settings
    const settingRows = await db
      .select()
      .from(systemSettings)
      .where(
        inArray(systemSettings.key, [
          "pre_sla_warning_hours_default",
          "pre_handling_expiry_reminder_hours",
          "approved_duration_reminder_hours",
          "approved_duration_expiry_hours",
          "needs_revision_reminder_hours",
          "needs_revision_expiry_hours",
          "sms_retry_max_attempts",
          "sms_retry_backoff_minutes",
        ])
      );
    const settingsMap = new Map(settingRows.map((r) => [r.key, r.valueJson]));
    const preSlaWarnHours =
      typeof settingsMap.get("pre_sla_warning_hours_default") === "number"
        ? (settingsMap.get("pre_sla_warning_hours_default") as number)
        : 4;
    const preExpiryHours =
      typeof settingsMap.get("pre_handling_expiry_reminder_hours") === "number"
        ? (settingsMap.get("pre_handling_expiry_reminder_hours") as number)
        : 24;
    const approvedReminderHours =
      typeof settingsMap.get("approved_duration_reminder_hours") === "number"
        ? (settingsMap.get("approved_duration_reminder_hours") as number)
        : 24;
    const approvedExpiryHours =
      typeof settingsMap.get("approved_duration_expiry_hours") === "number"
        ? (settingsMap.get("approved_duration_expiry_hours") as number)
        : 72;
    const revisionReminderHours =
      typeof settingsMap.get("needs_revision_reminder_hours") === "number"
        ? (settingsMap.get("needs_revision_reminder_hours") as number)
        : 24;
    const revisionExpiryHours =
      typeof settingsMap.get("needs_revision_expiry_hours") === "number"
        ? (settingsMap.get("needs_revision_expiry_hours") as number)
        : 168;
    const smsMaxAttempts =
      typeof settingsMap.get("sms_retry_max_attempts") === "number"
        ? (settingsMap.get("sms_retry_max_attempts") as number)
        : 3;
    const backoffRaw = settingsMap.get("sms_retry_backoff_minutes");
    const smsBackoffMins = Array.isArray(backoffRaw)
      ? backoffRaw.filter((n): n is number => typeof n === "number")
      : [2, 10, 30];

    // 0. Pre-SLA warning SMS to agency before 24h deadline expires
    const preSlaThreshold = new Date(now.getTime() + preSlaWarnHours * 3_600_000);
    const preSlaDue = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .update(agencyRequestCases)
        .set({ preSlaWarningSentAt: now, updatedAt: now })
        .where(
          and(
            eq(agencyRequestCases.status, "PENDING_OFFICE_RESPONSE"),
            isNull(agencyRequestCases.preSlaWarningSentAt),
            isNotNull(agencyRequestCases.responseDeadlineAt),
            lte(agencyRequestCases.responseDeadlineAt, preSlaThreshold),
            sql`${agencyRequestCases.responseDeadlineAt} > ${now.toISOString()}::timestamptz`
          )
        )
        .returning();
    });

    for (const c of preSlaDue) {
      const [settings] = await db
        .select({ notifyPhone: agencySettings.defaultResponseNotifyPhone })
        .from(agencySettings)
        .where(eq(agencySettings.agencyId, c.agencyId))
        .limit(1);
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);
      if (settings?.notifyPhone && req && c.responseDeadlineAt) {
        const hoursLeft = Math.max(
          1,
          Math.ceil((c.responseDeadlineAt.getTime() - now.getTime()) / 3_600_000)
        );
        await sendSystemPatternSms(db, {
          eventCode: "CASE_RESPONSE_DEADLINE_SOON",
          to: settings.notifyPhone,
          variables: [req.trackingCode, String(hoursLeft)],
          agencyId: c.agencyId,
          dedupKey: `PRE_SLA:${c.id}:${c.responseDeadlineAt.toISOString()}`,
          provider,
        });
        preSlaWarnedCount += 1;
      }
    }

    // 1. Timer A expiry: PENDING_OFFICE_RESPONSE past 24h SLA -> NO_RESPONSE (NO auto-transfer!)
    const expiredSlaCases = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      const updated = await tx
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
            isNotNull(agencyRequestCases.responseDeadlineAt),
            lte(agencyRequestCases.responseDeadlineAt, now)
          )
        )
        .returning();

      for (const c of updated) {
        await tx.insert(reviewActions).values({
          agencyId: c.agencyId,
          requestId: c.requestId,
          caseId: c.id,
          actionType: "SLA_EXPIRED",
          fromStatus: "PENDING_OFFICE_RESPONSE",
          toStatus: "NO_RESPONSE",
          actorRole: "SYSTEM",
        });
      }
      return updated;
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

      await createNotification(db, {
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

    // 2. Timer B configurable pre-expiry reminder (fires ONCE per active period via reminderSentAt)
    const reminderThreshold = new Date(now.getTime() + preExpiryHours * 3_600_000);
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
      await createNotification(db, {
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_EXPIRED",
        titleFa: "پایان مهلت رسیدگی پرونده",
        bodyFa: `مهلت رسیدگی پرونده ${req?.trackingCode ?? ""} به پایان رسید. می‌توانید آن را تمدید، منتقل یا بایگانی کنید.`,
      });
    }

    // 3b. APPROVED awaiting duration — AUTO-ARCHIVE expiry (run BEFORE reminder)
    const approvalExpiryBefore = new Date(now.getTime() - approvedExpiryHours * 3_600_000);
    const expiredApprovals = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      const updated = await tx
        .update(agencyRequestCases)
        .set({
          status: "ARCHIVED",
          archivedAt: now,
          operationalAccessRevokedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(agencyRequestCases.status, "APPROVED"),
            isNotNull(agencyRequestCases.officeRespondedAt),
            lte(agencyRequestCases.officeRespondedAt, approvalExpiryBefore)
          )
        )
        .returning();
      for (const c of updated) {
        await tx
          .update(assignments)
          .set({ isActive: false, endedAt: now })
          .where(and(eq(assignments.caseId, c.id), eq(assignments.isActive, true)));
        await tx.insert(reviewActions).values({
          agencyId: c.agencyId,
          requestId: c.requestId,
          caseId: c.id,
          actionType: "ARCHIVE",
          fromStatus: "APPROVED",
          toStatus: "ARCHIVED",
          reason: `بایگانی خودکار به دلیل عدم انتخاب مدت رسیدگی پس از ${approvedExpiryHours} ساعت.`,
          actorRole: "SYSTEM",
        });
      }
      return updated;
    });

    for (const c of expiredApprovals) {
      approvalExpiredCount += 1;
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);
      await writeAuditLog(db, {
        agencyId: c.agencyId,
        action: "CASE_APPROVED_TIMEOUT_ARCHIVED",
        entityType: "agency_request_case",
        entityId: c.id,
      });
      await createNotification(db, {
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_APPROVED_EXPIRED",
        titleFa: "بایگانی خودکار پرونده تأییدشده",
        bodyFa: `به دلیل عدم انتخاب مدت رسیدگی، پرونده ${req?.trackingCode ?? ""} پس از ${approvedExpiryHours} ساعت بایگانی شد.`,
      });
    }

    // 3c. APPROVED awaiting duration — single reminder
    const approvalRemindBefore = new Date(now.getTime() - approvedReminderHours * 3_600_000);
    const approvalRemindDue = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .update(agencyRequestCases)
        .set({ approvalReminderSentAt: now, updatedAt: now })
        .where(
          and(
            eq(agencyRequestCases.status, "APPROVED"),
            isNull(agencyRequestCases.approvalReminderSentAt),
            isNotNull(agencyRequestCases.officeRespondedAt),
            lte(agencyRequestCases.officeRespondedAt, approvalRemindBefore)
          )
        )
        .returning();
    });

    for (const c of approvalRemindDue) {
      approvalRemindedCount += 1;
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
      await createNotification(db, {
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_DURATION_REQUIRED_REMINDER",
        titleFa: "یادآوری انتخاب مدت رسیدگی",
        bodyFa: `پرونده ${req?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} تأیید شده است. لطفاً مدت رسیدگی را در پنل مشتری انتخاب کنید تا بایگانی نشود.`,
      });
      if (cust?.phone && req && agency) {
        await sendSystemPatternSms(db, {
          eventCode: "CASE_DURATION_REQUIRED",
          to: cust.phone,
          variables: [req.trackingCode, agency.nameFa],
          recipientUserId: c.customerUserId,
          agencyId: c.agencyId,
          dedupKey: `APPROVAL_REMINDER:${c.id}:${c.officeRespondedAt?.toISOString() ?? ""}`,
          provider,
        });
      }
    }

    // 3d. NEEDS_REVISION awaiting customer edits — AUTO-ARCHIVE expiry (run BEFORE reminder)
    const revisionExpiryBefore = new Date(now.getTime() - revisionExpiryHours * 3_600_000);
    const expiredRevisions = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      const updated = await tx
        .update(agencyRequestCases)
        .set({
          status: "ARCHIVED",
          archivedAt: now,
          operationalAccessRevokedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(agencyRequestCases.status, "NEEDS_REVISION"),
            sql`COALESCE(${agencyRequestCases.slaPausedAt}, ${agencyRequestCases.updatedAt}) <= ${revisionExpiryBefore.toISOString()}::timestamptz`
          )
        )
        .returning();
      for (const c of updated) {
        await tx
          .update(assignments)
          .set({ isActive: false, endedAt: now })
          .where(and(eq(assignments.caseId, c.id), eq(assignments.isActive, true)));
        await tx.insert(reviewActions).values({
          agencyId: c.agencyId,
          requestId: c.requestId,
          caseId: c.id,
          actionType: "ARCHIVE",
          fromStatus: "NEEDS_REVISION",
          toStatus: "ARCHIVED",
          reason: `بایگانی خودکار به دلیل عدم ارسال اصلاحات پس از ${revisionExpiryHours} ساعت.`,
          actorRole: "SYSTEM",
        });
      }
      return updated;
    });

    for (const c of expiredRevisions) {
      revisionExpiredCount += 1;
      const [req] = await db
        .select({ trackingCode: publicRequests.trackingCode })
        .from(publicRequests)
        .where(eq(publicRequests.id, c.requestId))
        .limit(1);
      await writeAuditLog(db, {
        agencyId: c.agencyId,
        action: "CASE_REVISION_TIMEOUT_ARCHIVED",
        entityType: "agency_request_case",
        entityId: c.id,
      });
      await createNotification(db, {
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_REVISION_EXPIRED",
        titleFa: "بایگانی خودکار پرونده نیازمند اصلاح",
        bodyFa: `به دلیل عدم ارسال اصلاحات، پرونده ${req?.trackingCode ?? ""} پس از ${revisionExpiryHours} ساعت بایگانی شد.`,
      });
    }

    // 3e. NEEDS_REVISION awaiting customer edits — single reminder
    const revisionRemindBefore = new Date(now.getTime() - revisionReminderHours * 3_600_000);
    const revisionRemindDue = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .update(agencyRequestCases)
        .set({ revisionReminderSentAt: now, updatedAt: now })
        .where(
          and(
            eq(agencyRequestCases.status, "NEEDS_REVISION"),
            isNull(agencyRequestCases.revisionReminderSentAt),
            sql`COALESCE(${agencyRequestCases.slaPausedAt}, ${agencyRequestCases.updatedAt}) <= ${revisionRemindBefore.toISOString()}::timestamptz`
          )
        )
        .returning();
    });

    for (const c of revisionRemindDue) {
      revisionRemindedCount += 1;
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
      await createNotification(db, {
        userId: c.customerUserId,
        agencyId: c.agencyId,
        kind: "CASE_NEEDS_REVISION_REMINDER",
        titleFa: "یادآوری ارسال اصلاحات پرونده",
        bodyFa: `پرونده ${req?.trackingCode ?? ""} همچنان در انتظار ارسال اصلاحات شماست تا از بایگانی خودکار جلوگیری شود.`,
      });
      if (cust?.phone && req && agency) {
        await sendSystemPatternSms(db, {
          eventCode: "CASE_NEEDS_REVISION",
          to: cust.phone,
          variables: [req.trackingCode, agency.nameFa],
          recipientUserId: c.customerUserId,
          agencyId: c.agencyId,
          dedupKey: `REVISION_REMINDER:${c.id}:${c.slaPausedAt?.toISOString() ?? ""}`,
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

    // 5. Retry transient FAILED bulk/system SMS messages with backoff (capped at smsMaxAttempts)
    const failedToRetry = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      return tx
        .select()
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.status, "FAILED"),
            isNotNull(smsMessages.batchId),
            lt(smsMessages.attempts, smsMaxAttempts),
            isNotNull(smsMessages.bodyText),
            sql`${smsMessages.eventCode} <> 'OTP_LOGIN'`,
            or(isNull(smsMessages.nextRetryAt), lte(smsMessages.nextRetryAt, now))
          )
        )
        .limit(20);
    });

    for (const msg of failedToRetry) {
      if (!msg.bodyText) continue;
      smsRetriedCount += 1;
      const attemptNum = msg.attempts + 1;
      const backoffMin =
        smsBackoffMins[Math.min(msg.attempts, Math.max(0, smsBackoffMins.length - 1))] ?? 10;
      const res = await provider
        .sendText({
          to: msg.recipientPhone,
          text: msg.bodyText,
          from: msg.senderNumber ?? undefined,
        })
        .catch((err: unknown) => ({
          ok: false,
          providerStatusCode: "EXCEPTION",
          errorMessage: err instanceof Error ? err.message : "Retry error",
          providerRecId: undefined,
        }));

      await withDbContext(db, { isSystemJob: true }, async (tx) => {
        await tx
          .update(smsMessages)
          .set({
            attempts: attemptNum,
            status: res.ok ? "SENT" : "FAILED",
            providerRecId: res.providerRecId ?? msg.providerRecId,
            providerStatusCode: res.providerStatusCode,
            lastError: res.ok ? null : (res.errorMessage ?? null),
            sentAt: res.ok ? now : null,
            nextRetryAt:
              res.ok || attemptNum >= smsMaxAttempts
                ? null
                : new Date(now.getTime() + backoffMin * 60_000),
          })
          .where(eq(smsMessages.id, msg.id));
      });
    }

    return {
      skippedLocked: false,
      preSlaWarnedCount,
      slaExpiredCount,
      reminderSentCount,
      handlingExpiredCount,
      approvalRemindedCount,
      approvalExpiredCount,
      revisionRemindedCount,
      revisionExpiredCount,
      smsPolledCount,
      smsRetriedCount,
    };
  } finally {
    await db.execute(sql`SELECT pg_advisory_unlock(${JOB_ADVISORY_LOCK_ID})`);
  }
}
