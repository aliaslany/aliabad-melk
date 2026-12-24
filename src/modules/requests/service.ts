import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyRequestCases,
  agencySettings,
  consentRecords,
  dealTypes,
  documents,
  fileAccessPermissions,
  publicRequestCriteria,
  publicRequestDocuments,
  publicRequests,
  recordLocations,
  recordVersions,
  reviewActions,
  systemSettings,
  users,
} from "@/db/schema";
import { encryptSensitiveField } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { HANDLING_DURATION_CODES, computeResponseDeadline } from "@/lib/timers";
import { writeAuditLog } from "@/modules/audit/service";
import { maybeDecrypt } from "@/modules/properties/service";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

const roleSelectionSchema = z.object({
  dealTypeId: z.string().uuid(),
  kind: z.enum(["PROPERTY_FILE", "CLIENT_REQUEST"]).optional(),
});

export const submitPublicRequestSchema = z.object({
  kind: z.enum(["PROPERTY_FILE", "CLIENT_REQUEST"]),
  dealTypeId: z.string().uuid(),
  roles: z.array(roleSelectionSchema).min(1).max(10).optional(),
  propertyTypeId: z.string().uuid(),
  locationId: z.string().uuid().optional().nullable(),
  desiredLocationIds: z.array(z.string().uuid()).optional().default([]),
  pendingLocationRequestId: z.string().uuid().optional().nullable(),
  manualLocationName: z.string().trim().max(120).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  addressNote: z.string().trim().max(400).optional().nullable(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2500).optional(),
  areaSqm: z.number().int().positive().max(10_000_000).optional().nullable(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  deedStatus: z.string().trim().max(120).optional().nullable(),
  exactAddress: z.string().trim().max(400).optional().nullable(),
  ownerContact: z.string().trim().max(120).optional().nullable(),
  payload: z.record(z.unknown()).optional().default({}),
  selectedAgencyId: z.string().uuid().optional(),
  originAgencySlug: z.string().trim().max(64).optional().nullable(),
  selectedDuration: z.enum(HANDLING_DURATION_CODES).optional().nullable(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "تأیید رضایت و شرایط استفاده از اطلاعات الزامی است." }),
  }),
  documentIds: z.array(z.string().uuid()).max(10).optional().default([]),
  requireMapPin: z.boolean().optional().default(false),
  criteria: z
    .object({
      locationIds: z.array(z.string().uuid()).optional().default([]),
      minBudgetToman: z.number().int().min(0).optional().nullable(),
      maxBudgetToman: z.number().int().min(0).optional().nullable(),
      minRentToman: z.number().int().min(0).optional().nullable(),
      maxRentToman: z.number().int().min(0).optional().nullable(),
      minAreaSqm: z.number().int().min(0).optional().nullable(),
      maxAreaSqm: z.number().int().min(0).optional().nullable(),
      minRooms: z.number().int().min(0).optional().nullable(),
      features: z.record(z.unknown()).optional().default({}),
    })
    .optional(),
});

export const saveDraftSchema = z.object({
  kind: z.enum(["PROPERTY_FILE", "CLIENT_REQUEST"]).default("PROPERTY_FILE"),
  dealTypeId: z.string().uuid(),
  roles: z.array(roleSelectionSchema).min(1).max(10).optional(),
  propertyTypeId: z.string().uuid(),
  selectedAgencyId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional().nullable(),
  desiredLocationIds: z.array(z.string().uuid()).optional().default([]),
  pendingLocationRequestId: z.string().uuid().optional().nullable(),
  manualLocationName: z.string().trim().max(120).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  addressNote: z.string().trim().max(400).optional().nullable(),
  title: z.string().trim().max(160).default("پیش‌نویس بدون عنوان"),
  description: z.string().trim().max(2500).optional().nullable(),
  areaSqm: z.number().int().positive().max(10_000_000).optional().nullable(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  deedStatus: z.string().trim().max(120).optional().nullable(),
  exactAddress: z.string().trim().max(400).optional().nullable(),
  ownerContact: z.string().trim().max(120).optional().nullable(),
  payload: z.record(z.unknown()).optional().default({}),
  documentIds: z.array(z.string().uuid()).max(10).optional().default([]),
  originAgencySlug: z.string().trim().max(64).optional().nullable(),
});

function maybeEncrypt(val?: string | null): string | null {
  if (!val) return null;
  const env = getEnv();
  if (env.DATA_ENCRYPTION_KEY && env.DATA_ENCRYPTION_KEY.length === 64) {
    return encryptSensitiveField(val, env.DATA_ENCRYPTION_KEY);
  }
  if (env.NODE_ENV === "production") {
    throw new Error("DATA_ENCRYPTION_KEY is required in production.");
  }
  return `dev-plain:${val}`;
}

const DRAFT_META_KEY = "_draftMeta";

const draftMetaSchema = z.object({
  roles: z.array(roleSelectionSchema).min(1).max(10).optional(),
  desiredLocationIds: z.array(z.string().uuid()).optional(),
  documentIds: z.array(z.string().uuid()).max(10).optional(),
});

function stripDraftMeta(payload?: Record<string, unknown> | null): Record<string, unknown> {
  if (!payload) return {};
  const copy = { ...payload };
  delete copy[DRAFT_META_KEY];
  return copy;
}

function makeTrackingCode(): string {
  return `AM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

async function resolveTargetAgency(db: AppDatabase, selectedAgencyId?: string) {
  const targetAgency = selectedAgencyId
    ? (
        await db
          .select()
          .from(agencies)
          .where(and(eq(agencies.id, selectedAgencyId), eq(agencies.status, "APPROVED")))
          .limit(1)
      )[0]
    : (
        await db
          .select()
          .from(agencies)
          .where(and(eq(agencies.isCentralDefault, true), eq(agencies.status, "APPROVED")))
          .limit(1)
      )[0];

  if (!targetAgency) {
    const err = new Error("دفتر املاک انتخاب‌شده معتبر یا تأییدشده نیست.") as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }
  return targetAgency;
}

/**
 * Autosaves a mobile draft submission.
 * Timer A (`requestReceivedAt` / `responseDeadlineAt`) stays strictly NULL until final submit!
 */
export async function saveDraftSubmission(
  db: AppDatabase,
  params: {
    customerUserId: string;
    draftCaseId?: string;
    input: z.input<typeof saveDraftSchema>;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const parsedDraft = saveDraftSchema.parse(params.input);
  const targetAgency = await resolveTargetAgency(db, parsedDraft.selectedAgencyId);

  return withDbContext(db, { userId: params.customerUserId, isSystemJob: true }, async (tx) => {
    const requestedDocIds = parsedDraft.documentIds ?? [];
    let verifiedDocIds: string[] = [];
    if (requestedDocIds.length > 0) {
      const ownedDocs = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(
          and(
            eq(documents.ownerUserId, params.customerUserId),
            inArray(documents.id, requestedDocIds)
          )
        );
      const ownedSet = new Set(ownedDocs.map((d) => d.id));
      verifiedDocIds = requestedDocIds.filter((id) => ownedSet.has(id));
    }

    const draftPayloadJson = {
      ...stripDraftMeta(parsedDraft.payload),
      [DRAFT_META_KEY]: {
        roles:
          parsedDraft.roles && parsedDraft.roles.length > 0
            ? parsedDraft.roles
            : [{ dealTypeId: parsedDraft.dealTypeId, kind: parsedDraft.kind }],
        desiredLocationIds: parsedDraft.desiredLocationIds ?? [],
        documentIds: verifiedDocIds,
      },
    };
    if (params.draftCaseId) {
      const [existingCase] = await tx
        .select()
        .from(agencyRequestCases)
        .where(
          and(
            eq(agencyRequestCases.id, params.draftCaseId),
            eq(agencyRequestCases.customerUserId, params.customerUserId),
            eq(agencyRequestCases.status, "DRAFT")
          )
        )
        .limit(1);
      if (!existingCase) {
        const err = new Error("پیش‌نویس یافت نشد.") as Error & { status?: number };
        err.status = 404;
        throw err;
      }

      const [updatedReq] = await tx
        .update(publicRequests)
        .set({
          kind: parsedDraft.kind,
          dealTypeId: parsedDraft.dealTypeId,
          propertyTypeId: parsedDraft.propertyTypeId,
          locationId: parsedDraft.locationId ?? null,
          pendingLocationRequestId: parsedDraft.pendingLocationRequestId ?? null,
          manualLocationName: parsedDraft.manualLocationName ?? null,
          latitude: parsedDraft.latitude ?? null,
          longitude: parsedDraft.longitude ?? null,
          addressNote: parsedDraft.addressNote ?? null,
          title: parsedDraft.title || "پیش‌نویس بدون عنوان",
          description: parsedDraft.description ?? null,
          areaSqm: parsedDraft.areaSqm ?? null,
          priceTotalToman: parsedDraft.priceTotalToman ?? null,
          depositToman: parsedDraft.depositToman ?? null,
          monthlyRentToman: parsedDraft.monthlyRentToman ?? null,
          deedStatus: parsedDraft.deedStatus ?? null,
          exactAddressEncrypted: maybeEncrypt(parsedDraft.exactAddress),
          ownerContactEncrypted: maybeEncrypt(parsedDraft.ownerContact),
          payloadJson: draftPayloadJson,
          updatedAt: now,
        })
        .where(eq(publicRequests.id, existingCase.requestId))
        .returning();

      await tx
        .update(agencyRequestCases)
        .set({ agencyId: targetAgency.id, updatedAt: now })
        .where(eq(agencyRequestCases.id, existingCase.id));

      return { request: updatedReq!, case: { ...existingCase, agencyId: targetAgency.id } };
    }

    const trackingCode = makeTrackingCode();
    const [reqRow] = await tx
      .insert(publicRequests)
      .values({
        customerUserId: params.customerUserId,
        trackingCode,
        kind: parsedDraft.kind,
        dealTypeId: parsedDraft.dealTypeId,
        propertyTypeId: parsedDraft.propertyTypeId,
        locationId: parsedDraft.locationId ?? null,
        pendingLocationRequestId: parsedDraft.pendingLocationRequestId ?? null,
        manualLocationName: parsedDraft.manualLocationName ?? null,
        latitude: parsedDraft.latitude ?? null,
        longitude: parsedDraft.longitude ?? null,
        addressNote: parsedDraft.addressNote ?? null,
        title: parsedDraft.title || "پیش‌نویس بدون عنوان",
        description: parsedDraft.description ?? null,
        areaSqm: parsedDraft.areaSqm ?? null,
        priceTotalToman: parsedDraft.priceTotalToman ?? null,
        depositToman: parsedDraft.depositToman ?? null,
        monthlyRentToman: parsedDraft.monthlyRentToman ?? null,
        deedStatus: parsedDraft.deedStatus ?? null,
        exactAddressEncrypted: maybeEncrypt(parsedDraft.exactAddress),
        ownerContactEncrypted: maybeEncrypt(parsedDraft.ownerContact),
        payloadJson: draftPayloadJson,
        originAgencySlug: parsedDraft.originAgencySlug ?? null,
        isDraft: true,
        selectedDuration: null,
        consentAcceptedAt: null,
      })
      .returning();

    const [caseRow] = await tx
      .insert(agencyRequestCases)
      .values({
        requestId: reqRow!.id,
        agencyId: targetAgency.id,
        customerUserId: params.customerUserId,
        status: "DRAFT",
        requestReceivedAt: null,
        responseDeadlineAt: null,
        officeResponseStatus: "PENDING",
        selectedDuration: null,
        handlingStartedAt: null,
        handlingExpiresAt: null,
      })
      .returning();

    return { request: reqRow!, case: caseRow! };
  });
}

export async function getDraftSubmission(
  db: AppDatabase,
  params: { customerUserId: string; draftCaseId: string }
) {
  return withDbContext(db, { userId: params.customerUserId }, async (tx) => {
    const [caseRow] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.draftCaseId),
          eq(agencyRequestCases.customerUserId, params.customerUserId),
          eq(agencyRequestCases.status, "DRAFT")
        )
      )
      .limit(1);
    if (!caseRow) return null;

    const [reqRow] = await tx
      .select()
      .from(publicRequests)
      .where(eq(publicRequests.id, caseRow.requestId))
      .limit(1);
    if (!reqRow) return null;

    const rawPayload = (reqRow.payloadJson ?? {}) as Record<string, unknown>;
    const parsedMeta = draftMetaSchema.safeParse(rawPayload[DRAFT_META_KEY]);
    const savedRoles =
      parsedMeta.success && parsedMeta.data.roles && parsedMeta.data.roles.length > 0
        ? parsedMeta.data.roles
        : [{ dealTypeId: reqRow.dealTypeId, kind: reqRow.kind }];
    const savedDesiredLocationIds =
      parsedMeta.success && parsedMeta.data.desiredLocationIds !== undefined
        ? parsedMeta.data.desiredLocationIds
        : reqRow.kind === "CLIENT_REQUEST" && reqRow.locationId
        ? [reqRow.locationId]
        : [];
    const savedDocIds = parsedMeta.success ? parsedMeta.data.documentIds ?? [] : [];
    let savedDocuments: Array<{
      id: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      category: string;
    }> = [];
    if (savedDocIds.length > 0) {
      const docRows = await tx
        .select({
          id: documents.id,
          originalName: documents.originalName,
          mimeType: documents.mimeType,
          sizeBytes: documents.sizeBytes,
          category: documents.category,
        })
        .from(documents)
        .where(
          and(
            eq(documents.ownerUserId, params.customerUserId),
            inArray(documents.id, savedDocIds)
          )
        );
      const docById = new Map(docRows.map((d) => [d.id, d]));
      savedDocuments = savedDocIds
        .map((id) => docById.get(id))
        .filter((d): d is NonNullable<typeof d> => Boolean(d));
    }

    return {
      draftCaseId: caseRow.id,
      agencyId: caseRow.agencyId,
      kind: reqRow.kind,
      dealTypeId: reqRow.dealTypeId,
      roles: savedRoles,
      propertyTypeId: reqRow.propertyTypeId,
      locationId: reqRow.locationId,
      desiredLocationIds: savedDesiredLocationIds,
      documents: savedDocuments,
      pendingLocationRequestId: reqRow.pendingLocationRequestId,
      manualLocationName: reqRow.manualLocationName,
      latitude: reqRow.latitude,
      longitude: reqRow.longitude,
      addressNote: reqRow.addressNote,
      title: reqRow.title === "پیش‌نویس بدون عنوان" ? "" : reqRow.title,
      description: reqRow.description ?? "",
      areaSqm: reqRow.areaSqm,
      priceTotalToman: reqRow.priceTotalToman,
      depositToman: reqRow.depositToman,
      monthlyRentToman: reqRow.monthlyRentToman,
      deedStatus: reqRow.deedStatus ?? "",
      exactAddress: maybeDecrypt(reqRow.exactAddressEncrypted) ?? "",
      ownerContact: maybeDecrypt(reqRow.ownerContactEncrypted) ?? "",
      payload: stripDraftMeta(rawPayload),
    };
  });
}

/**
 * Submits one or multiple selected roles in a single intake flow.
 * - Multi-role rule (Guide PDF p. 2): creates ONE independent `public_requests` + `agency_request_cases`
 *   + unique `trackingCode` + `record_versions (v1)` per selected role, grouped only by `submissionGroupId`.
 * - Rejecting, deleting, or editing one role NEVER affects sibling cases!
 * - Timer A starts NOW on final submit; Timer B stays NULL until office ACCEPT (+ customer duration choice).
 */
export async function submitPublicRequest(
  db: AppDatabase,
  params: {
    customerUserId: string;
    input: z.input<typeof submitPublicRequestSchema>;
    draftCaseId?: string;
    ipAddress?: string | null;
    smsProvider?: SmsProvider;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const parsedInput = submitPublicRequestSchema.parse(params.input);

  if (
    !parsedInput.locationId &&
    !parsedInput.pendingLocationRequestId &&
    !parsedInput.manualLocationName?.trim() &&
    parsedInput.desiredLocationIds.length === 0
  ) {
    const err = new Error("انتخاب موقعیت مکانی یا ثبت درخواست مکان جدید الزامی است.") as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  if (
    parsedInput.requireMapPin &&
    (parsedInput.latitude == null || parsedInput.longitude == null)
  ) {
    const err = new Error("ثبت نقطه روی نقشه الزامی است.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const input = parsedInput;

  const targetAgency = await resolveTargetAgency(db, input.selectedAgencyId);

  // Load configured SLA hours (default 24h calendar 24/7)
  const [slaSetting] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, "default_response_sla_hours"))
    .limit(1);
  const slaHours = typeof slaSetting?.valueJson === "number" ? slaSetting.valueJson : 24;
  const responseDeadlineAt = computeResponseDeadline(now, slaHours);

  const requestedRoles =
    input.roles && input.roles.length > 0
      ? input.roles
      : [{ dealTypeId: input.dealTypeId, kind: input.kind }];

  const dealTypeRows = await db
    .select()
    .from(dealTypes)
    .where(inArray(dealTypes.id, requestedRoles.map((r) => r.dealTypeId)));
  const dealTypeById = new Map(dealTypeRows.map((d) => [d.id, d]));

  const submissionGroupId = requestedRoles.length > 1 ? crypto.randomUUID() : null;

  const createdItems = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const results: Array<{
        request: typeof publicRequests.$inferSelect;
        case: typeof agencyRequestCases.$inferSelect;
        agency: typeof agencies.$inferSelect;
      }> = [];

      // If finalizing an existing DRAFT case, delete/retire draft marker on first role by reusing it cleanly
      let draftToReuse: { caseId: string; requestId: string } | null = null;
      if (params.draftCaseId) {
        const [d] = await tx
          .select()
          .from(agencyRequestCases)
          .where(
            and(
              eq(agencyRequestCases.id, params.draftCaseId),
              eq(agencyRequestCases.customerUserId, params.customerUserId),
              eq(agencyRequestCases.status, "DRAFT")
            )
          )
          .limit(1);
        if (d) draftToReuse = { caseId: d.id, requestId: d.requestId };
      }

      for (let idx = 0; idx < requestedRoles.length; idx++) {
        const roleSel = requestedRoles[idx]!;
        const dt = dealTypeById.get(roleSel.dealTypeId);
        const roleKind: "PROPERTY_FILE" | "CLIENT_REQUEST" =
          roleSel.kind ??
          (dt?.direction === "REQUEST"
            ? "CLIENT_REQUEST"
            : dt?.direction === "OFFER"
            ? "PROPERTY_FILE"
            : params.input.kind);

        const roleCode = dt?.code ?? null;
        const docIds = params.input.documentIds ?? [];
        const cleanSubmitPayload = stripDraftMeta(params.input.payload);
        const snapshot = {
          title: params.input.title,
          description: params.input.description ?? null,
          areaSqm: params.input.areaSqm ?? null,
          priceTotalToman: params.input.priceTotalToman ?? null,
          depositToman: params.input.depositToman ?? null,
          monthlyRentToman: params.input.monthlyRentToman ?? null,
          deedStatus: params.input.deedStatus ?? null,
          latitude: params.input.latitude ?? null,
          longitude: params.input.longitude ?? null,
          addressNote: params.input.addressNote ?? null,
          payload: cleanSubmitPayload,
        };

        let reqRow: typeof publicRequests.$inferSelect;
        let caseRow: typeof agencyRequestCases.$inferSelect;

        if (idx === 0 && draftToReuse) {
          const [uReq] = await tx
            .update(publicRequests)
            .set({
              submissionGroupId,
              kind: roleKind,
              dealTypeId: roleSel.dealTypeId,
              customerRoleCode: roleCode,
              propertyTypeId: params.input.propertyTypeId,
              locationId: params.input.locationId ?? null,
              pendingLocationRequestId: params.input.pendingLocationRequestId ?? null,
              manualLocationName: params.input.manualLocationName ?? null,
              latitude: params.input.latitude ?? null,
              longitude: params.input.longitude ?? null,
              addressNote: params.input.addressNote ?? null,
              title: params.input.title,
              description: params.input.description ?? null,
              areaSqm: params.input.areaSqm ?? null,
              priceTotalToman: params.input.priceTotalToman ?? null,
              depositToman: params.input.depositToman ?? null,
              monthlyRentToman: params.input.monthlyRentToman ?? null,
              deedStatus: params.input.deedStatus ?? null,
              exactAddressEncrypted: maybeEncrypt(params.input.exactAddress),
              ownerContactEncrypted: maybeEncrypt(params.input.ownerContact),
              payloadJson: cleanSubmitPayload,
              originAgencySlug: params.input.originAgencySlug ?? null,
              isDraft: false,
              submittedAt: now,
              selectedDuration: params.input.selectedDuration ?? null,
              consentAcceptedAt: now,
              updatedAt: now,
            })
            .where(eq(publicRequests.id, draftToReuse.requestId))
            .returning();
          reqRow = uReq!;

          const [uCase] = await tx
            .update(agencyRequestCases)
            .set({
              agencyId: targetAgency.id,
              status: "PENDING_OFFICE_RESPONSE",
              requestReceivedAt: now,
              responseDeadlineAt,
              officeResponseStatus: "PENDING",
              selectedDuration: params.input.selectedDuration ?? null,
              updatedAt: now,
            })
            .where(eq(agencyRequestCases.id, draftToReuse.caseId))
            .returning();
          caseRow = uCase!;
        } else {
          const trackingCode = makeTrackingCode();
          const [iReq] = await tx
            .insert(publicRequests)
            .values({
              customerUserId: params.customerUserId,
              submissionGroupId,
              trackingCode,
              kind: roleKind,
              dealTypeId: roleSel.dealTypeId,
              customerRoleCode: roleCode,
              propertyTypeId: params.input.propertyTypeId,
              locationId: params.input.locationId ?? null,
              pendingLocationRequestId: params.input.pendingLocationRequestId ?? null,
              manualLocationName: params.input.manualLocationName ?? null,
              latitude: params.input.latitude ?? null,
              longitude: params.input.longitude ?? null,
              addressNote: params.input.addressNote ?? null,
              title: params.input.title,
              description: params.input.description ?? null,
              areaSqm: params.input.areaSqm ?? null,
              priceTotalToman: params.input.priceTotalToman ?? null,
              depositToman: params.input.depositToman ?? null,
              monthlyRentToman: params.input.monthlyRentToman ?? null,
              deedStatus: params.input.deedStatus ?? null,
              exactAddressEncrypted: maybeEncrypt(params.input.exactAddress),
              ownerContactEncrypted: maybeEncrypt(params.input.ownerContact),
              payloadJson: cleanSubmitPayload,
              originAgencySlug: params.input.originAgencySlug ?? null,
              isDraft: false,
              submittedAt: now,
              selectedDuration: params.input.selectedDuration ?? null,
              consentAcceptedAt: now,
            })
            .returning();
          reqRow = iReq!;

          // Timer A starts NOW; Timer B stays NULL until formal ACCEPT (+ duration choice)
          const [iCase] = await tx
            .insert(agencyRequestCases)
            .values({
              requestId: reqRow.id,
              agencyId: targetAgency.id,
              customerUserId: params.customerUserId,
              status: "PENDING_OFFICE_RESPONSE",
              requestReceivedAt: now,
              responseDeadlineAt,
              officeResponseStatus: "PENDING",
              selectedDuration: params.input.selectedDuration ?? null,
              handlingStartedAt: null,
              handlingExpiresAt: null,
            })
            .returning();
          caseRow = iCase!;
        }

        // Persist separated location model (`PRIMARY_PROPERTY` vs `DESIRED_AREA`)
        if (roleKind === "PROPERTY_FILE") {
          await tx.insert(recordLocations).values({
            requestId: reqRow.id,
            locationId: params.input.locationId ?? null,
            pendingLocationRequestId: params.input.pendingLocationRequestId ?? null,
            manualLocationName: params.input.manualLocationName ?? null,
            relationType: "PRIMARY_PROPERTY",
            latitude: params.input.latitude ?? null,
            longitude: params.input.longitude ?? null,
            addressNote: params.input.addressNote ?? null,
          });
        } else {
          const desiredIds =
            input.desiredLocationIds.length > 0
              ? input.desiredLocationIds
              : input.locationId
              ? [input.locationId]
              : [];
          if (desiredIds.length > 0) {
            for (const locId of desiredIds) {
              await tx.insert(recordLocations).values({
                requestId: reqRow.id,
                locationId: locId,
                relationType: "DESIRED_AREA",
                latitude: params.input.latitude ?? null,
                longitude: params.input.longitude ?? null,
                addressNote: params.input.addressNote ?? null,
              });
            }
          } else if (params.input.pendingLocationRequestId || params.input.manualLocationName) {
            await tx.insert(recordLocations).values({
              requestId: reqRow.id,
              pendingLocationRequestId: params.input.pendingLocationRequestId ?? null,
              manualLocationName: params.input.manualLocationName ?? null,
              relationType: "DESIRED_AREA",
              latitude: params.input.latitude ?? null,
              longitude: params.input.longitude ?? null,
              addressNote: params.input.addressNote ?? null,
            });
          }
        }

        if (params.input.criteria || roleKind === "CLIENT_REQUEST") {
          await tx
            .insert(publicRequestCriteria)
            .values({
              requestId: reqRow.id,
              locationIdsJson:
                params.input.criteria?.locationIds?.length
                  ? params.input.criteria.locationIds
                  : input.desiredLocationIds.length
                  ? input.desiredLocationIds
                  : input.locationId
                  ? [input.locationId]
                  : [],
              minBudgetToman: params.input.criteria?.minBudgetToman ?? null,
              maxBudgetToman:
                params.input.criteria?.maxBudgetToman ??
                (typeof params.input.payload?.budgetMaxToman === "number"
                  ? params.input.payload.budgetMaxToman
                  : null),
              minRentToman: params.input.criteria?.minRentToman ?? null,
              maxRentToman: params.input.criteria?.maxRentToman ?? params.input.monthlyRentToman ?? null,
              minAreaSqm:
                params.input.criteria?.minAreaSqm ??
                (typeof params.input.payload?.minAreaSqm === "number"
                  ? params.input.payload.minAreaSqm
                  : null),
              maxAreaSqm:
                params.input.criteria?.maxAreaSqm ??
                (typeof params.input.payload?.maxAreaSqm === "number"
                  ? params.input.payload.maxAreaSqm
                  : null),
              minRooms: params.input.criteria?.minRooms ?? null,
              featuresJson: params.input.criteria?.features ?? {},
            })
            .onConflictDoNothing();
        }

        // Initial version v1 snapshot
        const [v1] = await tx
          .insert(recordVersions)
          .values({
            requestId: reqRow.id,
            caseId: caseRow.id,
            agencyId: targetAgency.id,
            customerUserId: params.customerUserId,
            versionNumber: 1,
            status: "APPROVED",
            isCurrent: true,
            snapshotJson: snapshot,
            documentIdsJson: docIds,
            changeSummary: "ثبت اولیه پرونده",
            createdByUserId: params.customerUserId,
            createdAt: now,
          })
          .returning();

        await tx
          .update(publicRequests)
          .set({ currentVersionId: v1!.id })
          .where(eq(publicRequests.id, reqRow.id));

        for (const docId of docIds) {
          await tx.insert(publicRequestDocuments).values({
            requestId: reqRow.id,
            documentId: docId,
            versionId: v1!.id,
            sectionKey: "ATTACHMENTS",
          });
          await tx.insert(fileAccessPermissions).values({
            documentId: docId,
            agencyId: targetAgency.id,
            canDownload: true,
            grantedByUserId: params.customerUserId,
          });
        }

        await tx.insert(reviewActions).values({
          agencyId: targetAgency.id,
          requestId: reqRow.id,
          caseId: caseRow.id,
          versionId: v1!.id,
          actionType: "SUBMIT",
          fromStatus: draftToReuse && idx === 0 ? "DRAFT" : null,
          toStatus: "PENDING_OFFICE_RESPONSE",
          actorUserId: params.customerUserId,
          actorRole: "CUSTOMER",
          metaJson: {
            trackingCode: reqRow.trackingCode,
            submissionGroupId,
            customerRoleCode: roleCode,
          },
        });

        await tx.insert(consentRecords).values({
          userId: params.customerUserId,
          agencyId: targetAgency.id,
          consentType: "DATA_PROCESSING",
          granted: true,
          metaJson: { requestId: reqRow.id, trackingCode: reqRow.trackingCode },
          ipAddress: params.ipAddress ?? null,
        });

        await writeAuditLog(tx, {
          actorUserId: params.customerUserId,
          agencyId: targetAgency.id,
          action: "PUBLIC_REQUEST_SUBMITTED",
          entityType: "agency_request_case",
          entityId: caseRow.id,
          diff: {
            trackingCode: reqRow.trackingCode,
            kind: roleKind,
            roleCode,
            submissionGroupId,
            duration: params.input.selectedDuration ?? null,
            responseDeadlineAt: responseDeadlineAt.toISOString(),
          },
          ipAddress: params.ipAddress ?? null,
        });

        results.push({ request: { ...reqRow, currentVersionId: v1!.id }, case: caseRow, agency: targetAgency });
      }

      return results;
    }
  );

  // Best-effort SMS alerts for each created case
  const [customer] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, params.customerUserId))
    .limit(1);
  const [settings] = await db
    .select({ notifyPhone: agencySettings.defaultResponseNotifyPhone })
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, targetAgency.id))
    .limit(1);

  for (const item of createdItems) {
    if (customer?.phone) {
      await sendSystemPatternSms(db, {
        eventCode: "REQUEST_SUBMITTED",
        to: customer.phone,
        variables: [item.request.trackingCode],
        recipientUserId: params.customerUserId,
        dedupKey: `REQUEST_SUBMITTED:${item.case.id}`,
        provider: params.smsProvider,
      });
    }
    if (settings?.notifyPhone) {
      await sendSystemPatternSms(db, {
        eventCode: "REQUEST_SENT_TO_AGENCY",
        to: settings.notifyPhone,
        variables: [item.request.trackingCode],
        agencyId: targetAgency.id,
        dedupKey: `REQUEST_SENT_TO_AGENCY:${item.case.id}`,
        provider: params.smsProvider,
      });
    }
  }

  // Return primary item plus `cases` array for multi-role consumers
  const first = createdItems[0]!;
  return {
    ...first,
    submissionGroupId,
    cases: createdItems,
  };
}
