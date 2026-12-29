import { and, desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencies,
  agencyRequestCases,
  agencySettings,
  fileAccessPermissions,
  publicRequestDocuments,
  publicRequests,
  recordVersions,
  reviewActions,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { createNotification } from "@/modules/notifications/service";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

export const createVersionEditSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2500).optional().nullable(),
  areaSqm: z.number().int().positive().max(10_000_000).optional().nullable(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  deedStatus: z.string().trim().max(120).optional().nullable(),
  payload: z.record(z.unknown()).optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  changeSummary: z.string().trim().max(400).optional(),
});

export const reviewVersionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Customer requests an edit on an approved/active case.
 * NEVER overwrites the active approved snapshot directly — creates a new PENDING_REVIEW version.
 */
export async function createCaseEditVersion(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    input: z.infer<typeof createVersionEditSchema>;
    ipAddress?: string | null;
    smsProvider?: SmsProvider;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();

  const created = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const [caseRow] = await tx
        .select()
        .from(agencyRequestCases)
        .where(
          and(
            eq(agencyRequestCases.id, params.caseId),
            eq(agencyRequestCases.customerUserId, params.customerUserId)
          )
        )
        .limit(1);
      if (!caseRow) {
        const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      if (!["APPROVED", "ACTIVE_HANDLING"].includes(caseRow.status)) {
        const err = new Error("ثبت نسخه ویرایشی جدید فقط برای پرونده‌های تأییدشده ممکن است.") as Error & {
          status?: number;
        };
        err.status = 409;
        throw err;
      }

      const [reqRow] = await tx
        .select()
        .from(publicRequests)
        .where(eq(publicRequests.id, caseRow.requestId))
        .limit(1);
      if (!reqRow) {
        const err = new Error("درخواست اصلی یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }

      const [verMax] = await tx
        .select({ maxVer: max(recordVersions.versionNumber) })
        .from(recordVersions)
        .where(eq(recordVersions.requestId, reqRow.id));
      const nextVersionNum = (verMax?.maxVer ?? 1) + 1;

      const existingDocs = await tx
        .select({ documentId: publicRequestDocuments.documentId })
        .from(publicRequestDocuments)
        .where(eq(publicRequestDocuments.requestId, reqRow.id));
      const currentDocIds = existingDocs.map((d) => d.documentId);
      const nextDocIds = params.input.documentIds ?? currentDocIds;

      const snapshot = {
        title: params.input.title ?? reqRow.title,
        description:
          params.input.description !== undefined ? params.input.description : reqRow.description,
        areaSqm: params.input.areaSqm !== undefined ? params.input.areaSqm : reqRow.areaSqm,
        priceTotalToman:
          params.input.priceTotalToman !== undefined
            ? params.input.priceTotalToman
            : reqRow.priceTotalToman,
        depositToman:
          params.input.depositToman !== undefined ? params.input.depositToman : reqRow.depositToman,
        monthlyRentToman:
          params.input.monthlyRentToman !== undefined
            ? params.input.monthlyRentToman
            : reqRow.monthlyRentToman,
        deedStatus:
          params.input.deedStatus !== undefined ? params.input.deedStatus : reqRow.deedStatus,
        payload: params.input.payload
          ? { ...(reqRow.payloadJson ?? {}), ...params.input.payload }
          : (reqRow.payloadJson ?? {}),
      };

      const [version] = await tx
        .insert(recordVersions)
        .values({
          requestId: reqRow.id,
          caseId: caseRow.id,
          agencyId: caseRow.agencyId,
          customerUserId: params.customerUserId,
          versionNumber: nextVersionNum,
          status: "PENDING_REVIEW",
          isCurrent: false,
          snapshotJson: snapshot,
          documentIdsJson: nextDocIds,
          changeSummary: params.input.changeSummary ?? null,
          createdByUserId: params.customerUserId,
          createdAt: now,
        })
        .returning();

      await tx.insert(reviewActions).values({
        agencyId: caseRow.agencyId,
        requestId: reqRow.id,
        caseId: caseRow.id,
        versionId: version!.id,
        actionType: "VERSION_SUBMITTED",
        fromStatus: caseRow.status,
        toStatus: caseRow.status,
        reason: params.input.changeSummary ?? null,
        actorUserId: params.customerUserId,
        actorRole: "CUSTOMER",
        metaJson: { versionNumber: nextVersionNum },
      });

      await writeAuditLog(tx, {
        actorUserId: params.customerUserId,
        agencyId: caseRow.agencyId,
        action: "CASE_VERSION_SUBMITTED",
        entityType: "record_version",
        entityId: version!.id,
        diff: { caseId: caseRow.id, versionNumber: nextVersionNum },
        ipAddress: params.ipAddress ?? null,
      });

      return { version: version!, caseRow, trackingCode: reqRow.trackingCode };
    }
  );

  // Best-effort notify agency phone
  const [settings] = await db
    .select({ notifyPhone: agencySettings.defaultResponseNotifyPhone })
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, created.caseRow.agencyId))
    .limit(1);
  if (settings?.notifyPhone) {
    await sendSystemPatternSms(db, {
      eventCode: "CASE_STATUS_CHANGED",
      to: settings.notifyPhone,
      variables: [created.trackingCode, `نسخه جدید ${created.version.versionNumber} در انتظار بررسی`],
      agencyId: created.caseRow.agencyId,
      dedupKey: `VER_SUBMIT:${created.version.id}`,
      provider: params.smsProvider,
    });
  }

  return created.version;
}

/**
 * Agency Manager reviews a customer-proposed version edit.
 * - APPROVE: promotes new version to current, keeps old version in history, updates materialized request fields.
 * - REJECT: REQUIRES reason, preserves old active version untouched, notifies customer.
 */
export async function reviewCaseEditVersion(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    caseId: string;
    versionId: string;
    input: z.infer<typeof reviewVersionSchema>;
    ipAddress?: string | null;
    smsProvider?: SmsProvider;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  if (params.input.decision === "REJECT" && !params.input.reason?.trim()) {
    const err = new Error("ثبت دلیل رد نسخه ویرایشی الزامی است.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const outcome = await withDbContext(db, { ...params.ctx, isSystemJob: true }, async (tx) => {
    const [version] = await tx
      .select()
      .from(recordVersions)
      .where(
        and(
          eq(recordVersions.id, params.versionId),
          eq(recordVersions.caseId, params.caseId),
          eq(recordVersions.agencyId, params.agencyId)
        )
      )
      .limit(1);
    if (!version) {
      const err = new Error("نسخه موردنظر در این دفتر یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    if (version.status !== "PENDING_REVIEW") {
      const err = new Error("این نسخه قبلاً بررسی شده است.") as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    const [reqRow] = await tx
      .select({ trackingCode: publicRequests.trackingCode })
      .from(publicRequests)
      .where(eq(publicRequests.id, version.requestId))
      .limit(1);

    if (params.input.decision === "REJECT") {
      const [rejected] = await tx
        .update(recordVersions)
        .set({
          status: "REJECTED",
          isCurrent: false,
          reviewedByUserId: params.actorUserId,
          reviewedAt: now,
          reviewNote: params.input.reason ?? null,
        })
        .where(eq(recordVersions.id, version.id))
        .returning();

      await tx.insert(reviewActions).values({
        agencyId: params.agencyId,
        requestId: version.requestId,
        caseId: params.caseId,
        versionId: version.id,
        actionType: "REJECT_VERSION",
        reason: params.input.reason ?? null,
        actorUserId: params.actorUserId,
        actorRole: "AGENCY_MANAGER",
        metaJson: { versionNumber: version.versionNumber },
      });

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: params.agencyId,
        action: "CASE_VERSION_REJECTED",
        entityType: "record_version",
        entityId: version.id,
        reason: params.input.reason ?? null,
        ipAddress: params.ipAddress ?? null,
      });

      return { version: rejected!, trackingCode: reqRow?.trackingCode ?? "" };
    }

    // APPROVE: demote prior current version, promote new one, update public_requests materialized fields
    await tx
      .update(recordVersions)
      .set({ isCurrent: false })
      .where(and(eq(recordVersions.requestId, version.requestId), eq(recordVersions.isCurrent, true)));

    const [approved] = await tx
      .update(recordVersions)
      .set({
        status: "APPROVED",
        isCurrent: true,
        reviewedByUserId: params.actorUserId,
        reviewedAt: now,
        reviewNote: params.input.reason ?? null,
      })
      .where(eq(recordVersions.id, version.id))
      .returning();

    const snap = version.snapshotJson as Record<string, unknown>;
    await tx
      .update(publicRequests)
      .set({
        title: typeof snap.title === "string" ? snap.title : undefined,
        description: snap.description === null ? null : typeof snap.description === "string" ? snap.description : undefined,
        areaSqm: snap.areaSqm === null ? null : typeof snap.areaSqm === "number" ? snap.areaSqm : undefined,
        priceTotalToman: snap.priceTotalToman === null ? null : typeof snap.priceTotalToman === "number" ? snap.priceTotalToman : undefined,
        depositToman: snap.depositToman === null ? null : typeof snap.depositToman === "number" ? snap.depositToman : undefined,
        monthlyRentToman: snap.monthlyRentToman === null ? null : typeof snap.monthlyRentToman === "number" ? snap.monthlyRentToman : undefined,
        deedStatus: snap.deedStatus === null ? null : typeof snap.deedStatus === "string" ? snap.deedStatus : undefined,
        payloadJson:
          snap.payload && typeof snap.payload === "object"
            ? (snap.payload as Record<string, unknown>)
            : undefined,
        currentVersionId: approved!.id,
        updatedAt: now,
      })
      .where(eq(publicRequests.id, version.requestId));

    // Attach newly added document IDs & grant agency read permission
    const docIds = Array.isArray(version.documentIdsJson) ? version.documentIdsJson : [];
    const existingDocs = await tx
      .select({ documentId: publicRequestDocuments.documentId })
      .from(publicRequestDocuments)
      .where(eq(publicRequestDocuments.requestId, version.requestId));
    const existingSet = new Set(existingDocs.map((d) => d.documentId));

    for (const docId of docIds) {
      if (!existingSet.has(docId)) {
        await tx.insert(publicRequestDocuments).values({
          requestId: version.requestId,
          documentId: docId,
          versionId: approved!.id,
          sectionKey: "ATTACHMENTS",
        });
        await tx.insert(fileAccessPermissions).values({
          documentId: docId,
          agencyId: params.agencyId,
          canDownload: true,
          grantedByUserId: version.customerUserId,
        });
      }
    }

    await tx.insert(reviewActions).values({
      agencyId: params.agencyId,
      requestId: version.requestId,
      caseId: params.caseId,
      versionId: approved!.id,
      actionType: "APPROVE_VERSION",
      reason: params.input.reason ?? null,
      actorUserId: params.actorUserId,
      actorRole: "AGENCY_MANAGER",
      metaJson: { versionNumber: version.versionNumber },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "CASE_VERSION_APPROVED",
      entityType: "record_version",
      entityId: approved!.id,
      diff: { versionNumber: version.versionNumber },
      ipAddress: params.ipAddress ?? null,
    });

    return { version: approved!, trackingCode: reqRow?.trackingCode ?? "" };
  });

  // Notify customer
  const [cust] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, outcome.version.customerUserId))
    .limit(1);
  const [agency] = await db
    .select({ nameFa: agencies.nameFa })
    .from(agencies)
    .where(eq(agencies.id, params.agencyId))
    .limit(1);

  if (cust?.phone && outcome.trackingCode) {
    await sendSystemPatternSms(db, {
      eventCode:
        params.input.decision === "APPROVE" ? "CASE_VERSION_APPROVED" : "CASE_VERSION_REJECTED",
      to: cust.phone,
      variables:
        params.input.decision === "APPROVE"
          ? [outcome.trackingCode, agency?.nameFa ?? ""]
          : [outcome.trackingCode],
      recipientUserId: outcome.version.customerUserId,
      agencyId: params.agencyId,
      dedupKey: `VER_REVIEW:${outcome.version.id}:${params.input.decision}`,
      provider: params.smsProvider,
    });
  }

  await createNotification(db, {
    userId: outcome.version.customerUserId,
    agencyId: params.agencyId,
    kind:
      params.input.decision === "APPROVE" ? "CASE_VERSION_APPROVED" : "CASE_VERSION_REJECTED",
    titleFa:
      params.input.decision === "APPROVE" ? "تأیید ویرایش پرونده" : "رد ویرایش پرونده",
    bodyFa:
      params.input.decision === "APPROVE"
        ? `نسخه ${outcome.version.versionNumber} پرونده ${outcome.trackingCode} تأیید و جایگزین شد.`
        : `نسخه ${outcome.version.versionNumber} پرونده ${outcome.trackingCode} رد شد (${params.input.reason ?? ""}). نسخه قبلی معتبر باقی ماند.`,
  });

  return outcome.version;
}

export async function listCaseVersions(db: AppDatabase, ctx: DbContext, caseId: string) {
  return withDbContext(db, ctx, async (tx) => {
    return tx
      .select()
      .from(recordVersions)
      .where(eq(recordVersions.caseId, caseId))
      .orderBy(desc(recordVersions.versionNumber));
  });
}
