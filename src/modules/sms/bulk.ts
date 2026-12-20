import crypto from "node:crypto";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencyCustomers,
  agencySettings,
  listings,
  smsBatches,
  smsMessages,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { writeAuditLog } from "@/modules/audit/service";
import { getSmsProvider } from "./factory";
import { estimateSmsSegments, type SmsProvider } from "./provider";

export const sendAgencyBulkSmsSchema = z.object({
  listingIds: z.array(z.string().uuid()).min(1).max(20),
  customerIds: z.array(z.string().uuid()).min(1).max(200),
  messageText: z.string().trim().min(5).max(1000),
});

/**
 * Sends a single/bulk SMS batch strictly from an agency's own listings & customer bank.
 * Enforces opt-out skipping, same-day deduplication, and internal per-agency usage ledger.
 */
export async function sendAgencyBulkSms(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof sendAgencyBulkSmsSchema>;
    provider?: SmsProvider;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const provider = params.provider ?? getSmsProvider();
  const env = getEnv();
  const dayBucket = now.toISOString().slice(0, 10);
  const listingHash = crypto
    .createHash("sha256")
    .update([...params.input.listingIds].sort().join(","))
    .digest("hex")
    .slice(0, 12);

  const [agencyCfg] = await db
    .select()
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, params.agencyId))
    .limit(1);
  const senderNumber = agencyCfg?.customSmsSender ?? env.MELIPAYAMAK_FROM_NUMBER ?? null;

  const prep = await withDbContext(db, params.ctx, async (tx) => {
    const ownedListings = await tx
      .select({ id: listings.id, fileCode: listings.fileCode })
      .from(listings)
      .where(
        and(
          eq(listings.agencyId, params.agencyId),
          inArray(listings.id, params.input.listingIds),
          isNull(listings.archivedAt)
        )
      );
    if (ownedListings.length !== params.input.listingIds.length) {
      const err = new Error("یکی یا چند مورد از فایل‌های انتخاب‌شده متعلق به این دفتر نیست.") as Error & {
        status?: number;
      };
      err.status = 403;
      throw err;
    }

    const ownedCustomers = await tx
      .select({
        id: agencyCustomers.id,
        fullName: agencyCustomers.fullName,
        phone: agencyCustomers.phone,
        smsOptOut: agencyCustomers.smsOptOut,
      })
      .from(agencyCustomers)
      .where(
        and(
          eq(agencyCustomers.agencyId, params.agencyId),
          inArray(agencyCustomers.id, params.input.customerIds),
          isNull(agencyCustomers.archivedAt)
        )
      );
    if (ownedCustomers.length !== params.input.customerIds.length) {
      const err = new Error("یکی یا چند مورد از مشتریان انتخاب‌شده متعلق به این دفتر نیست.") as Error & {
        status?: number;
      };
      err.status = 403;
      throw err;
    }

    const segmentsPerMsg = Math.max(1, estimateSmsSegments(params.input.messageText));
    const [batch] = await tx
      .insert(smsBatches)
      .values({
        agencyId: params.agencyId,
        createdByUserId: params.actorUserId,
        senderNumber,
        messageText: params.input.messageText,
        selectedListingIdsJson: params.input.listingIds,
        recipientCount: ownedCustomers.length,
        estimatedSegments: segmentsPerMsg * ownedCustomers.length,
        estimatedCostRial: 0,
        status: "PROCESSING",
      })
      .returning();

    return { batch: batch!, ownedCustomers, segmentsPerMsg };
  });

  let sentCount = 0;
  let skippedOptOut = 0;
  let skippedDup = 0;
  let failedCount = 0;

  for (const cust of prep.ownedCustomers) {
    const dedupKey = `BULK:${params.agencyId}:${cust.id}:${listingHash}:${dayBucket}`;

    if (cust.smsOptOut) {
      skippedOptOut += 1;
      await withDbContext(db, { isSystemJob: true }, async (tx) => {
        await tx
          .insert(smsMessages)
          .values({
            agencyId: params.agencyId,
            batchId: prep.batch.id,
            recipientPhone: cust.phone,
            senderNumber,
            eventCode: "AGENCY_BULK_LISTING",
            provider: provider.name,
            bodyText: params.input.messageText,
            segments: 0,
            dedupKey: `${dedupKey}:OPTOUT:${Date.now()}`,
            status: "SKIPPED_OPT_OUT",
          })
          .onConflictDoNothing();
      });
      continue;
    }

    const insertedMsgId = await withDbContext(db, { isSystemJob: true }, async (tx) => {
      const [row] = await tx
        .insert(smsMessages)
        .values({
          agencyId: params.agencyId,
          batchId: prep.batch.id,
          recipientPhone: cust.phone,
          senderNumber,
          eventCode: "AGENCY_BULK_LISTING",
          provider: provider.name,
          bodyText: params.input.messageText,
          segments: prep.segmentsPerMsg,
          dedupKey,
          status: "QUEUED",
          attempts: 1,
        })
        .onConflictDoNothing({ target: smsMessages.dedupKey })
        .returning({ id: smsMessages.id });
      return row?.id ?? null;
    });

    if (!insertedMsgId) {
      skippedDup += 1;
      continue;
    }

    const res = await provider.sendText({
      to: cust.phone,
      text: params.input.messageText,
      from: senderNumber ?? undefined,
    });

    await withDbContext(db, { isSystemJob: true }, async (tx) => {
      await tx
        .update(smsMessages)
        .set({
          status: res.ok ? "SENT" : "FAILED",
          providerRecId: res.providerRecId ?? null,
          providerStatusCode: res.providerStatusCode,
          lastError: res.errorMessage ?? null,
          sentAt: res.ok ? now : null,
        })
        .where(eq(smsMessages.id, insertedMsgId));
    });

    if (res.ok) sentCount += 1;
    else failedCount += 1;
  }

  await withDbContext(db, params.ctx, async (tx) => {
    await tx
      .update(smsBatches)
      .set({
        status: failedCount > 0 ? "PARTIAL_FAILURE" : "COMPLETED",
      })
      .where(eq(smsBatches.id, prep.batch.id));

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "AGENCY_BULK_SMS_SENT",
      entityType: "sms_batch",
      entityId: prep.batch.id,
      diff: { sentCount, skippedOptOut, skippedDup, failedCount },
      ipAddress: params.ipAddress ?? null,
    });
  });

  return {
    batchId: prep.batch.id,
    sentCount,
    skippedOptOut,
    skippedDup,
    failedCount,
  };
}

export async function listAgencySmsHistory(db: AppDatabase, ctx: DbContext) {
  return withDbContext(db, ctx, async (tx) => {
    const [batches, messages] = await Promise.all([
      tx.select().from(smsBatches).orderBy(desc(smsBatches.createdAt)).limit(30),
      tx.select().from(smsMessages).orderBy(desc(smsMessages.createdAt)).limit(100),
    ]);
    return { batches, messages };
  });
}
