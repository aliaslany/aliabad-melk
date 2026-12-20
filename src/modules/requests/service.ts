import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyRequestCases,
  agencySettings,
  consentRecords,
  fileAccessPermissions,
  publicRequestCriteria,
  publicRequestDocuments,
  publicRequests,
  systemSettings,
  users,
} from "@/db/schema";
import { encryptSensitiveField } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { HANDLING_DURATION_CODES, computeResponseDeadline } from "@/lib/timers";
import { writeAuditLog } from "@/modules/audit/service";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

export const submitPublicRequestSchema = z.object({
  kind: z.enum(["PROPERTY_FILE", "CLIENT_REQUEST"]),
  dealTypeId: z.string().uuid(),
  propertyTypeId: z.string().uuid(),
  locationId: z.string().uuid(),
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
  selectedDuration: z.enum(HANDLING_DURATION_CODES),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "تأیید رضایت و شرایط استفاده از اطلاعات الزامی است." }),
  }),
  documentIds: z.array(z.string().uuid()).optional().default([]),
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

export async function submitPublicRequest(
  db: AppDatabase,
  params: {
    customerUserId: string;
    input: z.infer<typeof submitPublicRequestSchema>;
    ipAddress?: string | null;
    smsProvider?: SmsProvider;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();

  // Resolve target agency (must be APPROVED; falls back to «علی‌آباد ملک» default if omitted)
  const targetAgency = params.input.selectedAgencyId
    ? (
        await db
          .select()
          .from(agencies)
          .where(
            and(eq(agencies.id, params.input.selectedAgencyId), eq(agencies.status, "APPROVED"))
          )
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

  // Load configured SLA hours (default 24h calendar 24/7)
  const [slaSetting] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, "default_response_sla_hours"))
    .limit(1);
  const slaHours = typeof slaSetting?.valueJson === "number" ? slaSetting.valueJson : 24;
  const responseDeadlineAt = computeResponseDeadline(now, slaHours);
  const trackingCode = `AM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const created = await withDbContext(
    db,
    { userId: params.customerUserId, isSystemJob: true },
    async (tx) => {
      const [reqRow] = await tx
        .insert(publicRequests)
        .values({
          customerUserId: params.customerUserId,
          trackingCode,
          kind: params.input.kind,
          dealTypeId: params.input.dealTypeId,
          propertyTypeId: params.input.propertyTypeId,
          locationId: params.input.locationId,
          title: params.input.title,
          description: params.input.description ?? null,
          areaSqm: params.input.areaSqm ?? null,
          priceTotalToman: params.input.priceTotalToman ?? null,
          depositToman: params.input.depositToman ?? null,
          monthlyRentToman: params.input.monthlyRentToman ?? null,
          deedStatus: params.input.deedStatus ?? null,
          exactAddressEncrypted: maybeEncrypt(params.input.exactAddress),
          ownerContactEncrypted: maybeEncrypt(params.input.ownerContact),
          payloadJson: params.input.payload ?? {},
          originAgencySlug: params.input.originAgencySlug ?? null,
          selectedDuration: params.input.selectedDuration,
          consentAcceptedAt: now,
        })
        .returning();

      if (params.input.criteria) {
        await tx.insert(publicRequestCriteria).values({
          requestId: reqRow!.id,
          locationIdsJson: params.input.criteria.locationIds ?? [],
          minBudgetToman: params.input.criteria.minBudgetToman ?? null,
          maxBudgetToman: params.input.criteria.maxBudgetToman ?? null,
          minRentToman: params.input.criteria.minRentToman ?? null,
          maxRentToman: params.input.criteria.maxRentToman ?? null,
          minAreaSqm: params.input.criteria.minAreaSqm ?? null,
          maxAreaSqm: params.input.criteria.maxAreaSqm ?? null,
          minRooms: params.input.criteria.minRooms ?? null,
          featuresJson: params.input.criteria.features ?? {},
        });
      }

      for (const docId of params.input.documentIds) {
        await tx.insert(publicRequestDocuments).values({
          requestId: reqRow!.id,
          documentId: docId,
          sectionKey: "ATTACHMENTS",
        });
        await tx.insert(fileAccessPermissions).values({
          documentId: docId,
          agencyId: targetAgency.id,
          canDownload: true,
          grantedByUserId: params.customerUserId,
        });
      }

      // Timer A starts NOW; Timer B (`handlingStartedAt` / `handlingExpiresAt`) stays NULL until formal ACCEPT
      const [caseRow] = await tx
        .insert(agencyRequestCases)
        .values({
          requestId: reqRow!.id,
          agencyId: targetAgency.id,
          customerUserId: params.customerUserId,
          status: "PENDING_OFFICE_RESPONSE",
          requestReceivedAt: now,
          responseDeadlineAt,
          officeResponseStatus: "PENDING",
          selectedDuration: params.input.selectedDuration,
          handlingStartedAt: null,
          handlingExpiresAt: null,
        })
        .returning();

      await tx.insert(consentRecords).values({
        userId: params.customerUserId,
        agencyId: targetAgency.id,
        consentType: "DATA_PROCESSING",
        granted: true,
        metaJson: { requestId: reqRow!.id, trackingCode },
        ipAddress: params.ipAddress ?? null,
      });

      await writeAuditLog(tx, {
        actorUserId: params.customerUserId,
        agencyId: targetAgency.id,
        action: "PUBLIC_REQUEST_SUBMITTED",
        entityType: "agency_request_case",
        entityId: caseRow!.id,
        diff: {
          trackingCode,
          kind: params.input.kind,
          duration: params.input.selectedDuration,
          responseDeadlineAt: responseDeadlineAt.toISOString(),
        },
        ipAddress: params.ipAddress ?? null,
      });

      return { request: reqRow!, case: caseRow!, agency: targetAgency };
    }
  );

  // Best-effort SMS alerts (customer + agency notification phone if configured)
  const [customer] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, params.customerUserId))
    .limit(1);

  if (customer?.phone) {
    await sendSystemPatternSms(db, {
      eventCode: "REQUEST_SUBMITTED",
      to: customer.phone,
      variables: [trackingCode],
      recipientUserId: params.customerUserId,
      dedupKey: `REQUEST_SUBMITTED:${created.case.id}`,
      provider: params.smsProvider,
    });
  }

  const [settings] = await db
    .select({ notifyPhone: agencySettings.defaultResponseNotifyPhone })
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, targetAgency.id))
    .limit(1);

  if (settings?.notifyPhone) {
    await sendSystemPatternSms(db, {
      eventCode: "REQUEST_SENT_TO_AGENCY",
      to: settings.notifyPhone,
      variables: [trackingCode],
      agencyId: targetAgency.id,
      dedupKey: `REQUEST_SENT_TO_AGENCY:${created.case.id}`,
      provider: params.smsProvider,
    });
  }

  return created;
}
