import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencies,
  agencyRequestCases,
  assignments,
  caseTransferHistory,
  consentRecords,
  fileAccessPermissions,
  interactions,
  notifications,
  publicRequestDocuments,
  publicRequests,
  systemSettings,
  users,
} from "@/db/schema";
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

export const agencyRespondSchema = z.object({
  decision: z.enum(["ACCEPT", "REJECT"]),
  rejectionReason: z.string().trim().max(500).optional(),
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
  const rejMode = (rejModeRow?.valueJson as string) ?? "optional";

  if (params.input.decision === "REJECT" && rejMode === "required" && !params.input.rejectionReason) {
    const err = new Error("ثبت دلیل رد درخواست الزامی است.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const outcome = await withDbContext(db, params.ctx, async (tx) => {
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

    if (existing.responseDeadlineAt.getTime() <= now.getTime()) {
      const err = new Error("مهلت ۲۴ ساعته پاسخ‌گویی به پایان رسیده است.") as Error & {
        status?: number;
      };
      err.status = 409;
      throw err;
    }

    if (params.input.decision === "ACCEPT") {
      // Timer B starts strictly NOW upon formal acceptance (Jalali/Asia-Tehran)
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
          updatedAt: now,
        })
        .where(eq(agencyRequestCases.id, existing.id))
        .returning();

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
        rejMode === "disabled" ? null : (params.input.rejectionReason ?? null);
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

  await db.insert(notifications).values({
    userId: outcome.customerUserId,
    agencyId: params.agencyId,
    kind: params.input.decision === "ACCEPT" ? "CASE_ACCEPTED" : "CASE_REJECTED",
    titleFa: params.input.decision === "ACCEPT" ? "تأیید پرونده" : "رد پرونده",
    bodyFa:
      params.input.decision === "ACCEPT"
        ? `پرونده ${reqInfo?.trackingCode ?? ""} توسط دفتر ${agency?.nameFa ?? ""} تأیید شد و مدت رسیدگی آغاز گردید.`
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
    return tx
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
        trackingCode: publicRequests.trackingCode,
        kind: publicRequests.kind,
        title: publicRequests.title,
        areaSqm: publicRequests.areaSqm,
        priceTotalToman: publicRequests.priceTotalToman,
        description: publicRequests.description,
      })
      .from(agencyRequestCases)
      .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
      .orderBy(desc(agencyRequestCases.requestReceivedAt));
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
        kind: publicRequests.kind,
        title: publicRequests.title,
        description: publicRequests.description,
        priceTotalToman: publicRequests.priceTotalToman,
        status: agencyRequestCases.status,
        rejectionReason: agencyRequestCases.rejectionReason,
        requestReceivedAt: agencyRequestCases.requestReceivedAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        officeRespondedAt: agencyRequestCases.officeRespondedAt,
        selectedDuration: agencyRequestCases.selectedDuration,
        handlingStartedAt: agencyRequestCases.handlingStartedAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
        closedAt: agencyRequestCases.closedAt,
        transferredAt: agencyRequestCases.transferredAt,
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
        title: publicRequests.title,
        description: publicRequests.description,
        priceTotalToman: publicRequests.priceTotalToman,
        status: agencyRequestCases.status,
        rejectionReason: agencyRequestCases.rejectionReason,
        requestReceivedAt: agencyRequestCases.requestReceivedAt,
        responseDeadlineAt: agencyRequestCases.responseDeadlineAt,
        officeRespondedAt: agencyRequestCases.officeRespondedAt,
        selectedDuration: agencyRequestCases.selectedDuration,
        handlingStartedAt: agencyRequestCases.handlingStartedAt,
        handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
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

    const [visibleInteractions, attachedDocs, transfers] = await Promise.all([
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
        })
        .from(publicRequestDocuments)
        .where(eq(publicRequestDocuments.requestId, caseRow.requestId)),
      tx
        .select()
        .from(caseTransferHistory)
        .where(eq(caseTransferHistory.requestId, caseRow.requestId))
        .orderBy(desc(caseTransferHistory.createdAt)),
    ]);

    return { case: caseRow, history: visibleInteractions, documents: attachedDocs, transfers };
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
      if (["TRANSFERRED", "DEAL_CLOSED", "CLOSED_BY_CUSTOMER"].includes(oldCase.status)) {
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
      const duration = (params.input.durationCode ?? oldCase.selectedDuration) as HandlingDurationCode;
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
