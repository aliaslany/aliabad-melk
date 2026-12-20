import { asc, desc, eq, sql } from "drizzle-orm";
import { withDbContext, type AppDatabase } from "@/db";
import { smsMessages, smsTemplates } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { writeAuditLog } from "@/modules/audit/service";
import { getSmsProvider } from "./factory";
import { estimateSmsSegments, type SmsProvider } from "./provider";

export async function listSmsTemplates(db: AppDatabase) {
  return db.select().from(smsTemplates).orderBy(asc(smsTemplates.eventCode));
}

export async function updateSmsTemplate(
  db: AppDatabase,
  params: {
    eventCode: string;
    melipayamakBodyId: string | null;
    bodyPreviewFa?: string;
    isEnabled?: boolean;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(smsTemplates)
    .where(eq(smsTemplates.eventCode, params.eventCode))
    .limit(1);

  if (!existing) {
    const err = new Error("قالب پیامک یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  const [updated] = await db
    .update(smsTemplates)
    .set({
      melipayamakBodyId: params.melipayamakBodyId?.trim() || null,
      bodyPreviewFa: params.bodyPreviewFa ?? existing.bodyPreviewFa,
      isEnabled: params.isEnabled ?? existing.isEnabled,
      updatedByUserId: params.actorUserId,
      updatedAt: new Date(),
    })
    .where(eq(smsTemplates.eventCode, params.eventCode))
    .returning();

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "SMS_TEMPLATE_UPDATED",
    entityType: "sms_template",
    entityId: params.eventCode,
    diff: {
      before: {
        melipayamakBodyId: existing.melipayamakBodyId,
        isEnabled: existing.isEnabled,
      },
      after: {
        melipayamakBodyId: updated!.melipayamakBodyId,
        isEnabled: updated!.isEnabled,
      },
    },
    ipAddress: params.ipAddress ?? null,
  });

  return updated!;
}

/**
 * Dispatches a pattern-based system SMS (OTP or lifecycle event) and logs it inside
 * the internal `sms_messages` ledger (under system-job RLS context).
 */
export async function sendSystemPatternSms(
  db: AppDatabase,
  params: {
    eventCode: string;
    to: string;
    variables: string[];
    recipientUserId?: string | null;
    agencyId?: string | null;
    envBodyIdFallback?: string;
    dedupKey?: string;
    provider?: SmsProvider;
    previewText?: string;
  }
): Promise<{ ok: boolean; status: string; providerRecId?: string; error?: string }> {
  const provider = params.provider ?? getSmsProvider();
  const [template] = await db
    .select()
    .from(smsTemplates)
    .where(eq(smsTemplates.eventCode, params.eventCode))
    .limit(1);

  if (template && !template.isEnabled) {
    return { ok: false, status: "TEMPLATE_DISABLED", error: "قالب پیامک غیرفعال است." };
  }

  const bodyId = template?.melipayamakBodyId ?? params.envBodyIdFallback ?? "";
  if (provider.name === "melipayamak" && !bodyId) {
    return {
      ok: false,
      status: "MISSING_BODY_ID",
      error: `شناسه پترن (bodyId) برای رویداد ${params.eventCode} تنظیم نشده است.`,
    };
  }

  const renderedPreview =
    params.previewText ??
    params.variables.reduce(
      (acc, v, i) => acc.replaceAll(`{${i}}`, v),
      template?.bodyPreviewFa ?? ""
    );

  // Persist initial ledger row using system-job RLS context
  const insertedId = await withDbContext(db, { isSystemJob: true }, async (tx) => {
    const [row] = await tx
      .insert(smsMessages)
      .values({
        agencyId: params.agencyId ?? null,
        recipientUserId: params.recipientUserId ?? null,
        recipientPhone: params.to,
        eventCode: params.eventCode,
        provider: provider.name,
        bodyText:
          params.eventCode === "OTP_LOGIN"
            ? "[OTP CODE REDACTED]"
            : renderedPreview || null,
        segments: Math.max(1, estimateSmsSegments(renderedPreview)),
        dedupKey: params.dedupKey ?? null,
        status: "QUEUED",
        attempts: 1,
      })
      .onConflictDoNothing({ target: smsMessages.dedupKey })
      .returning({ id: smsMessages.id });
    return row?.id ?? null;
  });

  if (!insertedId) {
    return { ok: true, status: "SKIPPED_DUP" };
  }

  try {
    const result = await provider.sendPattern({
      to: params.to,
      bodyId: bodyId || "0",
      variables: params.variables,
    });

    await withDbContext(db, { isSystemJob: true }, async (tx) => {
      await tx
        .update(smsMessages)
        .set({
          status: result.ok ? "SENT" : "FAILED",
          providerRecId: result.providerRecId ?? null,
          providerStatusCode: result.providerStatusCode,
          lastError: result.errorMessage ?? null,
          sentAt: result.ok ? new Date() : null,
        })
        .where(eq(smsMessages.id, insertedId));
    });

    return {
      ok: result.ok,
      status: result.ok ? "SENT" : "FAILED",
      providerRecId: result.providerRecId,
      error: result.errorMessage,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMS send error";
    await withDbContext(db, { isSystemJob: true }, async (tx) => {
      await tx
        .update(smsMessages)
        .set({ status: "FAILED", lastError: message })
        .where(eq(smsMessages.id, insertedId));
    });
    return { ok: false, status: "FAILED", error: message };
  }
}

export async function getSmsCreditAndLedgerSummary(db: AppDatabase) {
  const provider = getSmsProvider();
  const env = getEnv();
  const credit = await provider.getCredit().catch((err) => ({
    ok: false,
    errorMessage: err instanceof Error ? err.message : "خطا در دریافت موجودی",
    creditBalance: undefined,
  }));

  const summary = await withDbContext(db, { isCentralAdmin: true }, async (tx) => {
    const counts = await tx
      .select({
        status: smsMessages.status,
        count: sql<number>`count(*)::int`,
        segments: sql<number>`coalesce(sum(${smsMessages.segments}), 0)::int`,
      })
      .from(smsMessages)
      .groupBy(smsMessages.status);

    const recent = await tx
      .select({
        id: smsMessages.id,
        eventCode: smsMessages.eventCode,
        recipientPhone: smsMessages.recipientPhone,
        status: smsMessages.status,
        provider: smsMessages.provider,
        segments: smsMessages.segments,
        lastError: smsMessages.lastError,
        createdAt: smsMessages.createdAt,
      })
      .from(smsMessages)
      .orderBy(desc(smsMessages.createdAt))
      .limit(20);

    return { counts, recent };
  });

  return {
    provider: provider.name,
    fromLineConfigured: Boolean(env.MELIPAYAMAK_FROM_NUMBER),
    credit,
    ledger: summary,
  };
}
