import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencies,
  agencyRequestCases,
  agencySettings,
  assignments,
  caseTransferHistory,
  consentRecords,
  documents,
  fileAccessPermissions,
  interactions,
  publicRequestDocuments,
  publicRequests,
  recordLocations,
  recordVersions,
  reviewActions,
  systemSettings,
  users,
} from "@/db/schema";
import { createNotification } from "@/modules/notifications/service";
import {
  HANDLING_DURATION_CODES,
  computeHandlingExpiry,
  computeResponseDeadline,
  formatJalaliDateTime,
  type HandlingDurationCode,
} from "@/lib/timers";
import { writeAuditLog } from "@/modules/audit/service";
import { getSystemSettingBoolean } from "@/modules/settings/service";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";
import { buildSignedFileUrl } from "@/modules/storage/service";

export const agencyRespondSchema = z.object({
  decision: z.enum(["ACCEPT", "REJECT", "REQUEST_REVISION"]),
  rejectionReason: z.string().trim().max(500).optional(),
  revisionNote: z.string().trim().max(800).optional(),
});

export const customerSetDurationSchema = z.object({
  durationCode: z.enum(HANDLING_DURATION_CODES),
});

export const customerResubmitSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2500).optional().nullable(),
  areaSqm: z.number().int().positive().max(10_000_000).optional().nullable(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  deedStatus: z.string().trim().max(120).optional().nullable(),
  payload: z.record(z.unknown()).optional(),
  documentIds: z.array(z.string().uuid()).max(10).optional(),
  note: z.string().trim().max(400).optional(),
});

export const customerAttachDocsSchema = z.object({
  addDocumentIds: z.array(z.string().uuid()).max(10).optional().default([]),
  replaceDocumentId: z.string().uuid().optional().nullable(),
  replacementDocumentId: z.string().uuid().optional().nullable(),
  sectionKey: z.enum(["PHOTOS", "DEED", "ATTACHMENTS", "OTHER"]).default("ATTACHMENTS"),
});

export const customerRenewSchema = z.object({
  durationCode: z.enum(HANDLING_DURATION_CODES).optional(),
});

export const customerTransferSchema = z.object({
  targetAgencyId: z.string().uuid(),
  durationCode: z.enum(HANDLING_DURATION_CODES).optional(),
  selectedSections: z.array(z.string().trim().max(64)).optional(),
  selectedDocumentIds: z.array(z.string().uuid()).optional(),
  reason: z.string().trim().max(400).optional(),
  consentConfirmed: z.literal(true, {
    errorMap: () => ({ message: "تأیید آگاهانه انتقال پرونده الزامی است." }),
  }),
});

export const customerEditSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2500).optional().nullable(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
});

const DEFAULT_TRANSFER_SECTIONS = [
  "BASIC_INFO",
  "PRICE_AND_AREA",
  "DESCRIPTION",
  "ATTACHMENTS",
];

/**
 * Manager formally ACCEPTs or REJECTs a pending request.
 * - Viewing/opening the inbox NEVER stops Timer A.
 * - ACCEPT starts Timer B (Jalali/Asia-Tehran handling duration) from NOW.
 */
export async function respondToCaseByAgency(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    caseId: string;
    input: z.infer<typeof agencyRespondSchema>;
    smsProvider?: SmsProvider;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();

  const [rejModeRow] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "rejection_reason_mode"))
    .limit(1);
  const rejMode = (rejModeRow?.valueJson as string) ?? "required";

  if (
    params.input.decision === "REJECT" &&
    rejMode === "required" &&
    !params.input.rejectionReason?.trim()
  ) {
    const err = new Error("ثبت دلیل رد درخواست الزامی است.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (
    params.input.decision === "REQUEST_REVISION" &&
    !params.input.revisionNote?.trim()
  ) {
    const err = new Error("ثبت توضیح روشن برای موارد نیازمند اصلاح الزامی است.") as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const outcome = await withDbContext(db, { ...params.ctx, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.agencyId, params.agencyId)
        )
      )
      .limit(1);

    if (!existing) {
      const err = new Error("پرونده در این دفتر یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    if (existing.status !== "PENDING_OFFICE_RESPONSE") {
      const err = new Error("پاسخ رسمی قبلاً ثبت شده یا مهلت آن به پایان رسیده است.") as Error & {
        status?: number;
      };
      err.status = 409;
      throw err;
    }

    if (existing.responseDeadlineAt && existing.responseDeadlineAt.getTime() <= now.getTime()) {
      const err = new Error("مهلت ۲۴ ساعته پاسخ‌گویی به پایان رسیده است.") as Error & {
        status?: number;
      };
      err.status = 409;
      throw err;
    }

    if (params.input.decision === "REQUEST_REVISION") {
      const note = params.input.revisionNote!.trim();
      const [updated] = await tx
        .update(agencyRequestCases)
        .set({
          status: "NEEDS_REVISION",
          officeRespondedAt: now,
          slaPausedAt: now,
          officeResponseStatus: "NEEDS_REVISION",
          officeResponseByUserId: params.actorUserId,
          revisionNote: note,
          revisionReminderSentAt: null,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

      await tx.insert(reviewActions).values({
        agencyId: params.agencyId,
        requestId: existing.requestId,
        caseId: existing.id,
        actionType: "REQUEST_REVISION",
        fromStatus: existing.status,
        toStatus: "NEEDS_REVISION",
        reason: note,
        actorUserId: params.actorUserId,
        actorRole: "AGENCY_MANAGER",
      });

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: params.agencyId,
        action: "CASE_REVISION_REQUESTED",
        entityType: "agency_request_case",
        entityId: existing.id,
        reason: note,
        ipAddress: params.ipAddress ?? null,
      });

      return updated!;
    }

    if (params.input.decision === "ACCEPT") {
      // Option A (Flowchart 2): when selectedDuration is NULL, transition to APPROVED awaiting customer choice.
      // Legacy callers that pre-supplied selectedDuration start Timer B immediately.
      if (!existing.selectedDuration) {
        const [updated] = await tx
          .update(agencyRequestCases)
          .set({
            status: "APPROVED",
            officeRespondedAt: now,
            officeResponseStatus: "ACCEPTED",
            officeResponseByUserId: params.actorUserId,
            revisionNote: null,
            slaPausedAt: null,
            approvalReminderSentAt: null,
            updatedAt: now,
          })
          .where(eq(agencyRequestCases.id, existing.id))
          .returning();

        await tx.insert(reviewActions).values({
          agencyId: params.agencyId,
          requestId: existing.requestId,
          caseId: existing.id,
          actionType: "ACCEPT",
          fromStatus: existing.status,
          toStatus: "APPROVED",
          actorUserId: params.actorUserId,
          actorRole: "AGENCY_MANAGER",
          metaJson: { awaitingDuration: true },
        });

        await writeAuditLog(tx, {
          actorUserId: params.actorUserId,
          agencyId: params.agencyId,
          action: "CASE_ACCEPTED",
          entityType: "agency_request_case",
          entityId: existing.id,
          diff: { status: "APPROVED", awaitingDuration: true },
          ipAddress: params.ipAddress ?? null,
        });

        return updated!;
      }

      const handlingExpiresAt = computeHandlingExpiry(
        now,
        existing.selectedDuration as HandlingDurationCode
      );
      const [updated] = await tx
        .update(agencyRequestCases)
        .set({
          status: "ACTIVE_HANDLING",
          officeRespondedAt: now,
          officeResponseStatus: "ACCEPTED",
          officeResponseByUserId: params.actorUserId,
          handlingStartedAt: now,
          handlingExpiresAt,
          revisionNote: null,
          slaPausedAt: null,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

      await tx.insert(reviewActions).values({
        agencyId: params.agencyId,
        requestId: existing.requestId,
        caseId: existing.id,
        actionType: "ACCEPT",
        fromStatus: existing.status,
        toStatus: "ACTIVE_HANDLING",
        actorUserId: params.actorUserId,
        actorRole: "AGENCY_MANAGER",
        metaJson: {
          handlingStartedAt: now.toISOString(),
          handlingExpiresAt: handlingExpiresAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: params.agencyId,
        action: "CASE_ACCEPTED",
        entityType: "agency_request_case",
        entityId: existing.id,
        diff: {
          handlingStartedAt: now.toISOString(),
          handlingExpiresAt: handlingExpiresAt.toISOString(),
        },
        ipAddress: params.ipAddress ?? null,
      });

      return updated!;
    } else {
      const reasonText =
        rejMode === "disabled" ? null : (params.input.rejectionReason?.trim() ?? null);
      const [updated] = await tx
        .update(agencyRequestCases)
        .set({
          status: "REJECTED_BY_OFFICE",
          officeRespondedAt: now,
          officeResponseStatus: "REJECTED",
          officeResponseByUserId: params.actorUserId,
          rejectionReason: reasonText,
          operationalAccessRevokedAt: now,
          closedAt: now,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

      await tx.insert(reviewActions).values({
        agencyId: params.agencyId,
        requestId: existing.requestId,
        caseId: existing.id,
        actionType: "REJECT",
        fromStatus: existing.status,
        toStatus: "REJECTED_BY_OFFICE",
        reason: reasonText,
        actorUserId: params.actorUserId,
        actorRole: "AGENCY_MANAGER",
      });

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        agencyId: params.agencyId,
        action: "CASE_REJECTED",
        entityType: "agency_request_case",
        entityId: existing.id,
        reason: reasonText,
        ipAddress: params.ipAddress ?? null,
      });

      return updated!;
    }
  });

  // Notify customer via SMS + in-app
  const [reqInfo] = await db
    .select({ trackingCode: publicRequests.trackingCode })
    .from(publicRequests)
    .where(eq(publicRequests.id, outcome.requestId))
    .limit(1);
  const [cust] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, outcome.customerUserId))
    .limit(1);
  const [agency] = await db
    .select({ nameFa: agencies.nameFa })
    .from(agencies)
    .where(eq(agencies.id, params.agencyId))
    .limit(1);

  if (cust?.phone && reqInfo && agency) {
    if (params.input.decision === "REQUEST_REVISION") {
      await sendSystemPatternSms(db, {
        eventCode: "CASE_NEEDS_REVISION",
        to: cust.phone,
        variables: [reqInfo.trackingCode, agency.nameFa],
        recipientUserId: outcome.customerUserId,
        agencyId: params.agencyId,
        dedupKey: `RESPOND_REV:${outcome.id}:${now.getTime()}`,
        provider: params.smsProvider,
      });
    } else if (params.input.decision === "ACCEPT" && outcome.status === "APPROVED") {
      await sendSystemPatternSms(db, {
        eventCode: "CASE_DURATION_REQUIRED",
        to: cust.phone,
        variables: [reqInfo.trackingCode],
        recipientUserId: outcome.customerUserId,
        agencyId: params.agencyId,
        dedupKey: `RESPOND_DUR:${outcome.id}`,
        provider: params.smsProvider,
      });
    } else {
      await sendSystemPatternSms(db, {
        eventCode: params.input.decision === "ACCEPT" ? "CASE_ACCEPTED" : "CASE_REJECTED",
        to: cust.phone,
        variables: [reqInfo.trackingCode, agency.nameFa],
        recipientUserId: outcome.customerUserId,
        agencyId: params.agencyId,
        dedupKey: `RESPOND:${outcome.id}:${params.input.decision}`,
        provider: params.smsProvider,
      });
    }
  }

  await createNotification(db, {
    userId: outcome.customerUserId,
    agencyId: params.agencyId,
    kind:
      params.input.decision === "REQUEST_REVISION"
        ? "CASE_NEEDS_REVISION"
        : params.input.decision === "ACCEPT"
        ? outcome.status === "APPROVED"
          ? "CASE_DURATION_REQUIRED"
          : "CASE_ACCEPTED"
        : "CASE_REJECTED",
    titleFa:
      params.input.decision === "REQUEST_REVISION"
        ? "درخواست اصلاح پرونده"
        : params.input.decision === "ACCEPT"
        ? "تأیید پرونده"
        : "رد پرونده",
    bodyFa:
      params.input.decision === "REQUEST_REVISION"
        ? `پرونده ${reqInfo?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} نیازمند اصلاح است: ${outcome.revisionNote ?? ""}`
        : params.input.decision === "ACCEPT"
        ? outcome.status === "APPROVED"
          ? `پرونده ${reqInfo?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} تأیید شد. لطفاً مدت رسیدگی را در پنل انتخاب کنید.`
          : `پرونده ${reqInfo?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} تأیید شد و مدت رسیدگی آغاز گردید.`
        : `پرونده ${reqInfo?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} رد شد.`,
  });

  return outcome;
}

export async function closeDealByAgency(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    caseId: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return withDbContext(db, params.ctx, async (tx) => {
    const [updated] = await tx
      .update(agencyRequestCases)
      .set({
        status: "DEAL_CLOSED",
        closedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.agencyId, params.agencyId),
          eq(agencyRequestCases.status, "ACTIVE_HANDLING")
        )
      )
      .returning();
    if (!updated) return null;

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "CASE_DEAL_CLOSED",
      entityType: "agency_request_case",
      entityId: updated.id,
    });
    return updated;
  });
}

export async function listAgencyCases(db: AppDatabase, ctx: DbContext) {
  return withDbContext(db, ctx, async (tx) => {
    const rows = await tx
      .select({
        id: agencyRequestCases.id,
        requestId: agencyRequestCases.requestId,
        agencyId: agencyRequestCases.agencyId,
        status: agencyRequestCases.status,
        requestReceivedAt: agencyRequestCases.requestReceivedAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        officeRespondedAt: agencyRequestCases.officeRespondedAt,
        officeResponseStatus: agencyRequestCases.officeResponseStatus,
        selectedDuration: agencyRequestCases.selectedDuration,
        handlingStartedAt: agencyRequestCases.handlingStartedAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
        operationalAccessRevokedAt: agencyRequestCases.operationalAccessRevokedAt,
        revisionNote: agencyRequestCases.revisionNote,
        rejectionReason: agencyRequestCases.rejectionReason,
        requiresNextAction: agencyRequestCases.requiresNextAction,
        nextActionDueAt: agencyRequestCases.nextActionDueAt,
        trackingCode: publicRequests.trackingCode,
        kind: publicRequests.kind,
        customerRoleCode: publicRequests.customerRoleCode,
        submissionGroupId: publicRequests.submissionGroupId,
        title: publicRequests.title,
        areaSqm: publicRequests.areaSqm,
        priceTotalToman: publicRequests.priceTotalToman,
        depositToman: publicRequests.depositToman,
        monthlyRentToman: publicRequests.monthlyRentToman,
        description: publicRequests.description,
        latitude: publicRequests.latitude,
        longitude: publicRequests.longitude,
        manualLocationName: publicRequests.manualLocationName,
        addressNote: publicRequests.addressNote,
        payloadJson: publicRequests.payloadJson,
      })
      .from(agencyRequestCases)
      .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
      .orderBy(desc(agencyRequestCases.createdAt));

    const caseIds = rows.map((r) => r.id);
    const pendingVersions =
      caseIds.length > 0
        ? await tx
            .select()
            .from(recordVersions)
            .where(
              and(
                inArray(recordVersions.caseId, caseIds),
                eq(recordVersions.status, "PENDING_REVIEW")
              )
            )
            .orderBy(desc(recordVersions.versionNumber))
        : [];
    const pendingByCase = new Map<string, (typeof pendingVersions)[number]>();
    for (const v of pendingVersions) {
      if (v.caseId && !pendingByCase.has(v.caseId)) pendingByCase.set(v.caseId, v);
    }

    return rows.map((r) => ({
      ...r,
      pendingVersion: pendingByCase.get(r.id) ?? null,
    }));
  });
}

/**
 * Customer-safe DTO projection: NEVER returns internal office notes, office CRM data,
 * or non-customer-visible interactions.
 */
export async function listCustomerCases(db: AppDatabase, customerUserId: string) {
  const selectiveEnabled = await getSystemSettingBoolean(
    db,
    "transfer_selective_fields_enabled",
    true
  );

  const rows = await withDbContext(db, { userId: customerUserId }, async (tx) => {
    return tx
      .select({
        id: agencyRequestCases.id,
        requestId: agencyRequestCases.requestId,
        agencyId: agencyRequestCases.agencyId,
        agencyNameFa: agencies.nameFa,
        agencySlug: agencies.slug,
        trackingCode: publicRequests.trackingCode,
        submissionGroupId: publicRequests.submissionGroupId,
        customerRoleCode: publicRequests.customerRoleCode,
        kind: publicRequests.kind,
        title: publicRequests.title,
        description: publicRequests.description,
        areaSqm: publicRequests.areaSqm,
        priceTotalToman: publicRequests.priceTotalToman,
        depositToman: publicRequests.depositToman,
        monthlyRentToman: publicRequests.monthlyRentToman,
        latitude: publicRequests.latitude,
        longitude: publicRequests.longitude,
        manualLocationName: publicRequests.manualLocationName,
        addressNote: publicRequests.addressNote,
        status: agencyRequestCases.status,
        rejectionReason: agencyRequestCases.rejectionReason,
        revisionNote: agencyRequestCases.revisionNote,
        requestReceivedAt: agencyRequestCases.requestReceivedAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        officeRespondedAt: agencyRequestCases.officeRespondedAt,
        selectedDuration: agencyRequestCases.selectedDuration,
        handlingStartedAt: agencyRequestCases.handlingStartedAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
        closedAt: agencyRequestCases.closedAt,
        transferredAt: agencyRequestCases.transferredAt,
        archivedAt: agencyRequestCases.archivedAt,
      })
      .from(agencyRequestCases)
      .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
      .innerJoin(agencies, eq(agencyRequestCases.agencyId, agencies.id))
      .orderBy(desc(agencyRequestCases.createdAt));
  });

  return { selectiveTransferEnabled: selectiveEnabled, cases: rows };
}

export async function getCustomerCaseDetail(
  db: AppDatabase,
  params: { customerUserId: string; caseId: string }
) {
  return withDbContext(db, { userId: params.customerUserId }, async (tx) => {
    const [caseRow] = await tx
      .select({
        id: agencyRequestCases.id,
        requestId: agencyRequestCases.requestId,
        agencyId: agencyRequestCases.agencyId,
        agencyNameFa: agencies.nameFa,
        trackingCode: publicRequests.trackingCode,
        submissionGroupId: publicRequests.submissionGroupId,
        customerRoleCode: publicRequests.customerRoleCode,
        kind: publicRequests.kind,
        title: publicRequests.title,
        description: publicRequests.description,
        areaSqm: publicRequests.areaSqm,
        priceTotalToman: publicRequests.priceTotalToman,
        depositToman: publicRequests.depositToman,
        monthlyRentToman: publicRequests.monthlyRentToman,
        deedStatus: publicRequests.deedStatus,
        latitude: publicRequests.latitude,
        longitude: publicRequests.longitude,
        manualLocationName: publicRequests.manualLocationName,
        addressNote: publicRequests.addressNote,
        payloadJson: publicRequests.payloadJson,
        status: agencyRequestCases.status,
        rejectionReason: agencyRequestCases.rejectionReason,
        revisionNote: agencyRequestCases.revisionNote,
        requestReceivedAt: agencyRequestCases.requestReceivedAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        officeRespondedAt: agencyRequestCases.officeRespondedAt,
        selectedDuration: agencyRequestCases.selectedDuration,
        handlingStartedAt: agencyRequestCases.handlingStartedAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
        archivedAt: agencyRequestCases.archivedAt,
      })
      .from(agencyRequestCases)
      .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
      .innerJoin(agencies, eq(agencyRequestCases.agencyId, agencies.id))
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId)
        )
      )
      .limit(1);

    if (!caseRow) return null;

    const [visibleInteractions, attachedDocs, transfers, versions, locs, actions] =
      await Promise.all([
        tx
          .select({
            id: interactions.id,
            type: interactions.type,
            summary: interactions.summary,
            outcome: interactions.outcome,
            createdAt: interactions.createdAt,
          })
          .from(interactions)
          .where(
            and(
              eq(interactions.caseId, caseRow.id),
              eq(interactions.isVisibleToCustomer, true)
            )
          )
          .orderBy(desc(interactions.createdAt)),
        tx
          .select({
            documentId: publicRequestDocuments.documentId,
            sectionKey: publicRequestDocuments.sectionKey,
            replacedByDocumentId: publicRequestDocuments.replacedByDocumentId,
            originalName: documents.originalName,
            mimeType: documents.mimeType,
            sizeBytes: documents.sizeBytes,
          })
          .from(publicRequestDocuments)
          .innerJoin(documents, eq(publicRequestDocuments.documentId, documents.id))
          .where(eq(publicRequestDocuments.requestId, caseRow.requestId)),
        tx
          .select()
          .from(caseTransferHistory)
          .where(eq(caseTransferHistory.requestId, caseRow.requestId))
          .orderBy(desc(caseTransferHistory.createdAt)),
        tx
          .select()
          .from(recordVersions)
          .where(eq(recordVersions.requestId, caseRow.requestId))
          .orderBy(desc(recordVersions.versionNumber)),
        tx
          .select()
          .from(recordLocations)
          .where(eq(recordLocations.requestId, caseRow.requestId)),
        tx
          .select()
          .from(reviewActions)
          .where(eq(reviewActions.caseId, caseRow.id))
          .orderBy(desc(reviewActions.createdAt)),
      ]);

    const documentsWithUrls = attachedDocs
      .filter((d) => !d.replacedByDocumentId)
      .map((d) => ({
        ...d,
        signedUrl: buildSignedFileUrl({ fileId: d.documentId, userId: params.customerUserId }),
      }));

    return {
      case: caseRow,
      history: visibleInteractions,
      documents: documentsWithUrls,
      transfers,
      versions,
      locations: locs,
      reviewActions: actions,
    };
  });
}

export async function customerRenewCase(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    durationCode?: HandlingDurationCode;
    smsProvider?: SmsProvider;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const updated = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(agencyRequestCases)
        .where(
          and(
            eq(agencyRequestCases.id, params.caseId),
            eq(agencyRequestCases.customerUserId, params.customerUserId)
          )
        )
        .limit(1);

      if (!existing) {
        const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      if (!["ACTIVE_HANDLING", "EXPIRED"].includes(existing.status)) {
        const err = new Error("تمدید در وضعیت فعلی پرونده ممکن نیست.") as Error & {
          status?: number;
        };
        err.status = 409;
        throw err;
      }

      const duration = (params.durationCode ?? existing.selectedDuration) as HandlingDurationCode;
      const baseDate =
        existing.status === "ACTIVE_HANDLING" &&
        existing.handlingExpiresAt &&
        existing.handlingExpiresAt.getTime() > now.getTime()
          ? existing.handlingExpiresAt
          : now;
      const newExpiry = computeHandlingExpiry(baseDate, duration);

      const [row] = await tx
        .update(agencyRequestCases)
        .set({
          status: "ACTIVE_HANDLING",
          selectedDuration: duration,
          handlingExpiresAt: newExpiry,
          reminderSentAt: null,
          operationalAccessRevokedAt: null,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

      await tx.insert(consentRecords).values({
        userId: params.customerUserId,
        agencyId: existing.agencyId,
        consentType: "DATA_PROCESSING",
        granted: true,
        metaJson: { action: "RENEW", caseId: existing.id, duration },
        ipAddress: params.ipAddress ?? null,
      });

      await writeAuditLog(tx, {
        actorUserId: params.customerUserId,
        agencyId: existing.agencyId,
        action: "CASE_RENEWED",
        entityType: "agency_request_case",
        entityId: existing.id,
        diff: { newExpiry: newExpiry.toISOString(), duration },
        ipAddress: params.ipAddress ?? null,
      });

      return row!;
    }
  );

  const [cust] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, params.customerUserId))
    .limit(1);
  const [req] = await db
    .select({ trackingCode: publicRequests.trackingCode })
    .from(publicRequests)
    .where(eq(publicRequests.id, updated.requestId))
    .limit(1);
  if (cust?.phone && req && updated.handlingExpiresAt) {
    await sendSystemPatternSms(db, {
      eventCode: "CASE_RENEWED",
      to: cust.phone,
      variables: [req.trackingCode, formatJalaliDateTime(updated.handlingExpiresAt)],
      recipientUserId: params.customerUserId,
      provider: params.smsProvider,
    });
  }

  return updated;
}

export async function customerCloseCase(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return withDbContext(db, { userId: params.customerUserId, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId)
        )
      )
      .limit(1);
    if (!existing) {
      const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    const [updated] = await tx
      .update(agencyRequestCases)
      .set({
        status: "CLOSED_BY_CUSTOMER",
        closedAt: now,
        operationalAccessRevokedAt: now,
        updatedAt: now,
      })
      .where(eq(agencyRequestCases.id, existing.id))
      .returning();

    await tx
      .update(assignments)
      .set({ isActive: false, endedAt: now })
      .where(and(eq(assignments.caseId, existing.id), eq(assignments.isActive, true)));

    await writeAuditLog(tx, {
      actorUserId: params.customerUserId,
      agencyId: existing.agencyId,
      action: "CASE_CLOSED_BY_CUSTOMER",
      entityType: "agency_request_case",
      entityId: existing.id,
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
}

/**
 * Explicit customer-initiated transfer to another approved agency.
 * - Never triggered automatically!
 * - Respects Central Admin toggle `transfer_selective_fields_enabled`:
 *   - true  -> customer's checkbox selection controls transferred sections & document IDs
 *   - false -> default full transfer payload applies
 * - Revokes previous agency operational access & active agent assignments & file permissions
 * - Preserves full immutable history in `case_transfer_history` and `audit_logs`
 */
export async function customerTransferCase(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    input: z.infer<typeof customerTransferSchema>;
    smsProvider?: SmsProvider;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const selectiveEnabled = await getSystemSettingBoolean(
    db,
    "transfer_selective_fields_enabled",
    true
  );

  const [targetAgency] = await db
    .select()
    .from(agencies)
    .where(and(eq(agencies.id, params.input.targetAgencyId), eq(agencies.status, "APPROVED")))
    .limit(1);
  if (!targetAgency) {
    const err = new Error("دفتر مقصد معتبر یا تأییدشده نیست.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const [slaSetting] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "default_response_sla_hours"))
    .limit(1);
  const slaHours = typeof slaSetting?.valueJson === "number" ? slaSetting.valueJson : 24;

  const result = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const [oldCase] = await tx
        .select()
        .from(agencyRequestCases)
        .where(
          and(
            eq(agencyRequestCases.id, params.caseId),
            eq(agencyRequestCases.customerUserId, params.customerUserId)
          )
        )
        .limit(1);
      if (!oldCase) {
        const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      if (oldCase.agencyId === targetAgency.id) {
        const err = new Error("دفتر مقصد نمی‌تواند با دفتر فعلی یکسان باشد.") as Error & {
          status?: number;
        };
        err.status = 400;
        throw err;
      }
      if (
        ["DRAFT", "TRANSFERRED", "DEAL_CLOSED", "CLOSED_BY_CUSTOMER", "ARCHIVED"].includes(
          oldCase.status
        )
      ) {
        const err = new Error("انتقال در وضعیت فعلی پرونده ممکن نیست.") as Error & {
          status?: number;
        };
        err.status = 409;
        throw err;
      }

      const attachedDocs = await tx
        .select({ documentId: publicRequestDocuments.documentId })
        .from(publicRequestDocuments)
        .where(eq(publicRequestDocuments.requestId, oldCase.requestId));
      const allDocIds = attachedDocs.map((d) => d.documentId);

      // Admin toggle controls whether customer's selective checkboxes take effect
      const transferredSections = selectiveEnabled
        ? (params.input.selectedSections && params.input.selectedSections.length > 0
            ? params.input.selectedSections
            : DEFAULT_TRANSFER_SECTIONS)
        : DEFAULT_TRANSFER_SECTIONS;

      const transferredDocIds = selectiveEnabled
        ? (params.input.selectedDocumentIds
            ? params.input.selectedDocumentIds.filter((id) => allDocIds.includes(id))
            : allDocIds)
        : allDocIds;

      // 1. Revoke old case operational access & deactivate old agent assignments
      await tx
        .update(agencyRequestCases)
        .set({
          status: "TRANSFERRED",
          transferredAt: now,
          operationalAccessRevokedAt: now,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, oldCase.id));

      await tx
        .update(assignments)
        .set({ isActive: false, endedAt: now })
        .where(and(eq(assignments.caseId, oldCase.id), eq(assignments.isActive, true)));

      // Revoke previous agency's document permissions for this request's documents
      for (const docId of allDocIds) {
        await tx
          .update(fileAccessPermissions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(fileAccessPermissions.documentId, docId),
              eq(fileAccessPermissions.agencyId, oldCase.agencyId),
              isNull(fileAccessPermissions.revokedAt)
            )
          );
      }

      // 2. Create fresh case at target agency with new 24h SLA (Timer B starts only on new ACCEPT)
      const duration = (params.input.durationCode ?? oldCase.selectedDuration ?? "1M") as HandlingDurationCode;
      const [newCase] = await tx
        .insert(agencyRequestCases)
        .values({
          requestId: oldCase.requestId,
          agencyId: targetAgency.id,
          customerUserId: params.customerUserId,
          status: "PENDING_OFFICE_RESPONSE",
          requestReceivedAt: now,
          responseDeadlineAt: computeResponseDeadline(now, slaHours),
          officeResponseStatus: "PENDING",
          selectedDuration: duration,
          allowedSectionsJson: transferredSections,
          allowedDocumentIdsJson: transferredDocIds,
          previousCaseId: oldCase.id,
        })
        .returning();

      // Grant permissions ONLY for transferred documents
      for (const docId of transferredDocIds) {
        await tx.insert(fileAccessPermissions).values({
          documentId: docId,
          agencyId: targetAgency.id,
          canDownload: true,
          grantedByUserId: params.customerUserId,
        });
      }

      // 3. Immutable transfer history + consent + audit log
      const [historyRow] = await tx
        .insert(caseTransferHistory)
        .values({
          requestId: oldCase.requestId,
          fromCaseId: oldCase.id,
          toCaseId: newCase!.id,
          fromAgencyId: oldCase.agencyId,
          toAgencyId: targetAgency.id,
          initiatedByUserId: params.customerUserId,
          reason: params.input.reason ?? null,
          selectiveTransferEnabledAtTime: selectiveEnabled,
          transferredSectionsJson: transferredSections,
          transferredDocumentIdsJson: transferredDocIds,
          consentConfirmedAt: now,
        })
        .returning();

      await tx.insert(consentRecords).values({
        userId: params.customerUserId,
        agencyId: targetAgency.id,
        consentType: "CASE_TRANSFER",
        granted: true,
        metaJson: {
          fromCaseId: oldCase.id,
          toCaseId: newCase!.id,
          selectiveEnabled,
          transferredSections,
          transferredDocIds,
        },
        ipAddress: params.ipAddress ?? null,
      });

      await writeAuditLog(tx, {
        actorUserId: params.customerUserId,
        agencyId: targetAgency.id,
        action: "CASE_TRANSFERRED",
        entityType: "agency_request_case",
        entityId: newCase!.id,
        reason: params.input.reason ?? null,
        diff: {
          fromCaseId: oldCase.id,
          fromAgencyId: oldCase.agencyId,
          toAgencyId: targetAgency.id,
          selectiveEnabled,
          transferredSections,
          transferredDocCount: transferredDocIds.length,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return { oldCaseId: oldCase.id, newCase: newCase!, history: historyRow!, selectiveEnabled };
    }
  );

  const [cust] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, params.customerUserId))
    .limit(1);
  const [req] = await db
    .select({ trackingCode: publicRequests.trackingCode })
    .from(publicRequests)
    .where(eq(publicRequests.id, result.newCase.requestId))
    .limit(1);
  if (cust?.phone && req) {
    await sendSystemPatternSms(db, {
      eventCode: "CASE_TRANSFERRED",
      to: cust.phone,
      variables: [req.trackingCode, targetAgency.nameFa],
      recipientUserId: params.customerUserId,
      agencyId: targetAgency.id,
      dedupKey: `TRANSFER:${result.newCase.id}`,
      provider: params.smsProvider,
    });
  }

  return result;
}

/**
 * Post-approval handling duration selection (Flowchart 2 Option A):
 * `APPROVED` -> `ACTIVE_HANDLING`, anchored to `officeRespondedAt` (default) or `now` per system_settings.
 */
export async function customerSetHandlingDuration(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    durationCode: HandlingDurationCode;
    ipAddress?: string | null;
    smsProvider?: SmsProvider;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const [anchorRow] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "handling_duration_anchor"))
    .limit(1);
  const anchorMode =
    anchorRow?.valueJson === "DURATION_SELECTED_AT"
      ? "DURATION_SELECTED_AT"
      : "OFFICE_ACCEPTED_AT";

  const updated = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(agencyRequestCases)
        .where(
          and(
            eq(agencyRequestCases.id, params.caseId),
            eq(agencyRequestCases.customerUserId, params.customerUserId)
          )
        )
        .limit(1);
      if (!existing) {
        const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      if (existing.status !== "APPROVED") {
        const err = new Error("تعیین مدت رسیدگی فقط پس از تأیید دفتر و در وضعیت تأییدشده ممکن است.") as Error & {
          status?: number;
        };
        err.status = 409;
        throw err;
      }

      const startAnchor =
        anchorMode === "OFFICE_ACCEPTED_AT" && existing.officeRespondedAt
          ? existing.officeRespondedAt
          : now;
      const handlingExpiresAt = computeHandlingExpiry(startAnchor, params.durationCode);

      const [row] = await tx
        .update(agencyRequestCases)
        .set({
          status: "ACTIVE_HANDLING",
          selectedDuration: params.durationCode,
          handlingStartedAt: startAnchor,
          handlingExpiresAt,
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

      await tx
        .update(publicRequests)
        .set({ selectedDuration: params.durationCode, updatedAt: now })
        .where(eq(publicRequests.id, existing.requestId));

      await tx.insert(reviewActions).values({
        agencyId: existing.agencyId,
        requestId: existing.requestId,
        caseId: existing.id,
        actionType: "SET_DURATION",
        fromStatus: "APPROVED",
        toStatus: "ACTIVE_HANDLING",
        actorUserId: params.customerUserId,
        actorRole: "CUSTOMER",
        metaJson: {
          durationCode: params.durationCode,
          anchorMode,
          handlingStartedAt: startAnchor.toISOString(),
          handlingExpiresAt: handlingExpiresAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorUserId: params.customerUserId,
        agencyId: existing.agencyId,
        action: "CASE_DURATION_SET",
        entityType: "agency_request_case",
        entityId: existing.id,
        diff: { durationCode: params.durationCode, anchorMode, handlingExpiresAt },
        ipAddress: params.ipAddress ?? null,
      });

      return row!;
    }
  );

  return updated;
}

/**
 * Customer revises and resubmits a case in NEEDS_REVISION (or REJECTED_BY_OFFICE back to same agency).
 * Clears slaPausedAt and restarts Timer A (24h calendar SLA) fresh from NOW.
 */
export async function customerResubmitRevisedCase(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    input: z.infer<typeof customerResubmitSchema>;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const [slaSetting] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "default_response_sla_hours"))
    .limit(1);
  const slaHours = typeof slaSetting?.valueJson === "number" ? slaSetting.valueJson : 24;
  const responseDeadlineAt = computeResponseDeadline(now, slaHours);

  const resubmitted = await withDbContext(db, { userId: params.customerUserId, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId)
        )
      )
      .limit(1);
    if (!existing) {
      const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    if (!["NEEDS_REVISION", "REJECTED_BY_OFFICE"].includes(existing.status)) {
      const err = new Error("ارسال مجدد اصلاحات در این وضعیت ممکن نیست.") as Error & {
        status?: number;
      };
      err.status = 409;
      throw err;
    }

    const [reqRow] = await tx
      .select()
      .from(publicRequests)
      .where(eq(publicRequests.id, existing.requestId))
      .limit(1);
    if (!reqRow) throw new Error("درخواست اصلی یافت نشد.");

    await tx
      .update(publicRequests)
      .set({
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
        payloadJson: params.input.payload
          ? { ...(reqRow.payloadJson ?? {}), ...params.input.payload }
          : reqRow.payloadJson,
        updatedAt: now,
      })
      .where(eq(publicRequests.id, reqRow.id));

    const [updated] = await tx
      .update(agencyRequestCases)
      .set({
        status: "PENDING_OFFICE_RESPONSE",
        officeResponseStatus: "PENDING",
        requestReceivedAt: now,
        responseDeadlineAt,
        slaPausedAt: null,
        operationalAccessRevokedAt: null,
        closedAt: null,
        revisionNote: null,
        rejectionReason: null,
        revisionReminderSentAt: null,
        approvalReminderSentAt: null,
        updatedAt: now,
      })
      .where(eq(agencyRequestCases.id, existing.id))
      .returning();

    if (params.input.documentIds && params.input.documentIds.length > 0) {
      for (const docId of params.input.documentIds) {
        await tx.insert(publicRequestDocuments).values({
          requestId: reqRow.id,
          documentId: docId,
          sectionKey: "ATTACHMENTS",
        });
        await tx.insert(fileAccessPermissions).values({
          documentId: docId,
          agencyId: existing.agencyId,
          canDownload: true,
          grantedByUserId: params.customerUserId,
        });
      }
    }

    await tx.insert(reviewActions).values({
      agencyId: existing.agencyId,
      requestId: reqRow.id,
      caseId: existing.id,
      actionType: "RESUBMIT",
      fromStatus: existing.status,
      toStatus: "PENDING_OFFICE_RESPONSE",
      reason: params.input.note ?? null,
      actorUserId: params.customerUserId,
      actorRole: "CUSTOMER",
    });

    await writeAuditLog(tx, {
      actorUserId: params.customerUserId,
      agencyId: existing.agencyId,
      action: "CASE_RESUBMITTED",
      entityType: "agency_request_case",
      entityId: existing.id,
      reason: params.input.note ?? null,
      ipAddress: params.ipAddress ?? null,
    });

    return { updated: updated!, trackingCode: reqRow.trackingCode };
  });

  // Alert agency manager that customer submitted revisions (Flowchart 1: دریافت اصلاحات -> پنل مدیر دفتر)
  const [settings] = await db
    .select({ notifyPhone: agencySettings.defaultResponseNotifyPhone })
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, resubmitted.updated.agencyId))
    .limit(1);
  if (settings?.notifyPhone) {
    await sendSystemPatternSms(db, {
      eventCode: "REQUEST_SENT_TO_AGENCY",
      to: settings.notifyPhone,
      variables: [resubmitted.trackingCode],
      agencyId: resubmitted.updated.agencyId,
      dedupKey: `RESUBMIT:${resubmitted.updated.id}:${now.getTime()}`,
    });
  }

  return resubmitted.updated;
}

/**
 * Soft delete / archive per Guide PDF Section 12 — preserves all history, versions, and audit logs.
 */
export async function customerArchiveCase(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return withDbContext(db, { userId: params.customerUserId, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId)
        )
      )
      .limit(1);
    if (!existing) {
      const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    const [updated] = await tx
      .update(agencyRequestCases)
      .set({
        status: "ARCHIVED",
        archivedAt: now,
        closedAt: existing.closedAt ?? now,
        operationalAccessRevokedAt: existing.operationalAccessRevokedAt ?? now,
        updatedAt: now,
      })
      .where(eq(agencyRequestCases.id, existing.id))
      .returning();

    await tx
      .update(assignments)
      .set({ isActive: false, endedAt: now })
      .where(and(eq(assignments.caseId, existing.id), eq(assignments.isActive, true)));

    await tx.insert(reviewActions).values({
      agencyId: existing.agencyId,
      requestId: existing.requestId,
      caseId: existing.id,
      actionType: "ARCHIVE",
      fromStatus: existing.status,
      toStatus: "ARCHIVED",
      actorUserId: params.customerUserId,
      actorRole: "CUSTOMER",
    });

    await writeAuditLog(tx, {
      actorUserId: params.customerUserId,
      agencyId: existing.agencyId,
      action: "CASE_ARCHIVED",
      entityType: "agency_request_case",
      entityId: existing.id,
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
}

/**
 * Allows customer to add or replace attachments after submission (Guide PDF p. 3 & p. 7).
 */
const DIRECT_ATTACH_ALLOWED_STATUSES = new Set([
  "PENDING_OFFICE_RESPONSE",
  "NEEDS_REVISION",
  "APPROVED",
  "ACTIVE_HANDLING",
]);

export async function customerAddOrReplaceDocuments(
  db: AppDatabase,
  params: {
    customerUserId: string;
    caseId: string;
    input: z.infer<typeof customerAttachDocsSchema>;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const [maxRow] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "max_attachments_per_case"))
    .limit(1);
  const maxAttachments = typeof maxRow?.valueJson === "number" ? maxRow.valueJson : 10;

  return withDbContext(db, { userId: params.customerUserId, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId)
        )
      )
      .limit(1);
    if (!existing) {
      const err = new Error("پرونده یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    if (
      existing.operationalAccessRevokedAt !== null ||
      !DIRECT_ATTACH_ALLOWED_STATUSES.has(existing.status)
    ) {
      const err = new Error(
        "امکان افزودن یا جایگزینی مستقیم فایل در وضعیت فعلی این پرونده وجود ندارد."
      ) as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    const activeDocs = await tx
      .select()
      .from(publicRequestDocuments)
      .where(
        and(
          eq(publicRequestDocuments.requestId, existing.requestId),
          isNull(publicRequestDocuments.replacedByDocumentId)
        )
      );

    if (params.input.replaceDocumentId && params.input.replacementDocumentId) {
      if (!activeDocs.some((d) => d.documentId === params.input.replaceDocumentId)) {
        const err = new Error("فایل انتخاب‌شده برای جایگزینی متعلق به این پرونده نیست.") as Error & {
          status?: number;
        };
        err.status = 400;
        throw err;
      }
      await tx
        .update(publicRequestDocuments)
        .set({ replacedByDocumentId: params.input.replacementDocumentId })
        .where(
          and(
            eq(publicRequestDocuments.requestId, existing.requestId),
            eq(publicRequestDocuments.documentId, params.input.replaceDocumentId)
          )
        );
      await tx
        .update(fileAccessPermissions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(fileAccessPermissions.documentId, params.input.replaceDocumentId),
            eq(fileAccessPermissions.agencyId, existing.agencyId),
            isNull(fileAccessPermissions.revokedAt)
          )
        );
      await tx.insert(publicRequestDocuments).values({
        requestId: existing.requestId,
        documentId: params.input.replacementDocumentId,
        sectionKey: params.input.sectionKey,
      });
      await tx.insert(fileAccessPermissions).values({
        documentId: params.input.replacementDocumentId,
        agencyId: existing.agencyId,
        canDownload: true,
        grantedByUserId: params.customerUserId,
      });
    }

    if (activeDocs.length + params.input.addDocumentIds.length > maxAttachments) {
      const err = new Error(`حداکثر ${maxAttachments} فایل پیوست برای هر پرونده مجاز است.`) as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    }

    for (const docId of params.input.addDocumentIds) {
      await tx.insert(publicRequestDocuments).values({
        requestId: existing.requestId,
        documentId: docId,
        sectionKey: params.input.sectionKey,
      });
      await tx.insert(fileAccessPermissions).values({
        documentId: docId,
        agencyId: existing.agencyId,
        canDownload: true,
        grantedByUserId: params.customerUserId,
      });
    }

    await writeAuditLog(tx, {
      actorUserId: params.customerUserId,
      agencyId: existing.agencyId,
      action: "CASE_DOCUMENTS_UPDATED",
      entityType: "agency_request_case",
      entityId: existing.id,
      diff: {
        added: params.input.addDocumentIds.length,
        replaced: Boolean(params.input.replaceDocumentId),
      },
    });

    return { ok: true };
  });
}


/**
 * Full tenant-scoped case inspection for Agency Manager (Flowchart 1: بررسی اولیه اطلاعات + تاریخچه).
 */
export async function getAgencyCaseDetail(
  db: AppDatabase,
  params: { ctx: DbContext; agencyId: string; actorUserId: string; caseId: string }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [caseRow] = await tx
      .select({
        id: agencyRequestCases.id,
        requestId: agencyRequestCases.requestId,
        agencyId: agencyRequestCases.agencyId,
        status: agencyRequestCases.status,
        trackingCode: publicRequests.trackingCode,
        kind: publicRequests.kind,
        customerRoleCode: publicRequests.customerRoleCode,
        title: publicRequests.title,
        description: publicRequests.description,
        areaSqm: publicRequests.areaSqm,
        priceTotalToman: publicRequests.priceTotalToman,
        depositToman: publicRequests.depositToman,
        monthlyRentToman: publicRequests.monthlyRentToman,
        deedStatus: publicRequests.deedStatus,
        latitude: publicRequests.latitude,
        longitude: publicRequests.longitude,
        manualLocationName: publicRequests.manualLocationName,
        addressNote: publicRequests.addressNote,
        payloadJson: publicRequests.payloadJson,
        revisionNote: agencyRequestCases.revisionNote,
        rejectionReason: agencyRequestCases.rejectionReason,
        requiresNextAction: agencyRequestCases.requiresNextAction,
        nextActionDueAt: agencyRequestCases.nextActionDueAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
        operationalAccessRevokedAt: agencyRequestCases.operationalAccessRevokedAt,
      })
      .from(agencyRequestCases)
      .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.agencyId, params.agencyId)
        )
      )
      .limit(1);

    if (!caseRow) return null;

    const [locs, attachedDocs, actions, caseInteractions, versions] = await Promise.all([
      tx.select().from(recordLocations).where(eq(recordLocations.requestId, caseRow.requestId)),
      tx
        .select({
          documentId: publicRequestDocuments.documentId,
          sectionKey: publicRequestDocuments.sectionKey,
          replacedByDocumentId: publicRequestDocuments.replacedByDocumentId,
          originalName: documents.originalName,
          mimeType: documents.mimeType,
          sizeBytes: documents.sizeBytes,
        })
        .from(publicRequestDocuments)
        .innerJoin(documents, eq(publicRequestDocuments.documentId, documents.id))
        .where(eq(publicRequestDocuments.requestId, caseRow.requestId)),
      tx
        .select()
        .from(reviewActions)
        .where(eq(reviewActions.caseId, caseRow.id))
        .orderBy(desc(reviewActions.createdAt)),
      tx
        .select()
        .from(interactions)
        .where(eq(interactions.caseId, caseRow.id))
        .orderBy(desc(interactions.createdAt)),
      tx
        .select()
        .from(recordVersions)
        .where(eq(recordVersions.caseId, caseRow.id))
        .orderBy(desc(recordVersions.versionNumber)),
    ]);

    const docsWithUrls = attachedDocs
      .filter((d) => !d.replacedByDocumentId)
      .map((d) => ({
        ...d,
        signedUrl: buildSignedFileUrl({ fileId: d.documentId, userId: params.actorUserId }),
      }));

    return {
      case: caseRow,
      locations: locs,
      documents: docsWithUrls,
      reviewActions: actions,
      interactions: caseInteractions,
      versions,
    };
  });
}

/**
 * Agency soft-archive (Flowchart 1: پایان یا بایگانی). Preserves history & revokes active assignments.
 */
export async function agencyArchiveCase(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    caseId: string;
    reason?: string;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return withDbContext(db, { ...params.ctx, isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.caseId),
          eq(agencyRequestCases.agencyId, params.agencyId)
        )
      )
      .limit(1);
    if (!existing) {
      const err = new Error("پرونده در این دفتر یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    const [updated] = await tx
      .update(agencyRequestCases)
      .set({
        status: "ARCHIVED",
        archivedAt: now,
        closedAt: existing.closedAt ?? now,
        operationalAccessRevokedAt: existing.operationalAccessRevokedAt ?? now,
        requiresNextAction: false,
        nextActionDueAt: null,
        updatedAt: now,
      })
      .where(eq(agencyRequestCases.id, existing.id))
      .returning();

    await tx
      .update(assignments)
      .set({ isActive: false, endedAt: now })
      .where(and(eq(assignments.caseId, existing.id), eq(assignments.isActive, true)));

    await tx.insert(reviewActions).values({
      agencyId: params.agencyId,
      requestId: existing.requestId,
      caseId: existing.id,
      actionType: "ARCHIVE",
      fromStatus: existing.status,
      toStatus: "ARCHIVED",
      reason: params.reason ?? null,
      actorUserId: params.actorUserId,
      actorRole: "AGENCY_MANAGER",
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "CASE_ARCHIVED_BY_AGENCY",
      entityType: "agency_request_case",
      entityId: existing.id,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
}
