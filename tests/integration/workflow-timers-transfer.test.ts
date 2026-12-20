import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  agencyRequestCases,
  caseTransferHistory,
  dealTypes,
  documents,
  fileAccessPermissions,
  locations,
  propertyTypes,
  users,
} from "@/db/schema";
import { createInteraction } from "@/modules/activities/service";
import {
  customerCloseCase,
  customerRenewCase,
  customerTransferCase,
  respondToCaseByAgency,
} from "@/modules/cases/service";
import { runScheduledJobs } from "@/modules/jobs/runner";
import { submitPublicRequest } from "@/modules/requests/service";
import { updateSystemSetting } from "@/modules/settings/service";
import { MockSmsProvider } from "@/modules/sms/provider";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phase 4 — Dual Independent Timers, Jobs, Renew, Close & Admin-Toggleable Selective Transfer", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  const suffix = Date.now().toString(36);

  let agency1Id = "";
  let agency2Id = "";
  let mgr1UserId = "";
  let mgr2UserId = "";
  let customerUserId = "";
  let adminUserId = "";
  let locationId = "";
  let dealTypeId = "";
  let propertyTypeId = "";

  beforeAll(async () => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    const [loc] = await appDb.select().from(locations).limit(1);
    const [dt] = await appDb.select().from(dealTypes).limit(1);
    const [pt] = await appDb.select().from(propertyTypes).limit(1);
    locationId = loc!.id;
    dealTypeId = dt!.id;
    propertyTypeId = pt!.id;

    const [a1, a2] = await appDb
      .insert(agencies)
      .values([
        { slug: `wf-1-${suffix}`, nameFa: "دفتر اول", status: "APPROVED" },
        { slug: `wf-2-${suffix}`, nameFa: "دفتر دوم", status: "APPROVED" },
      ])
      .returning();
    agency1Id = a1!.id;
    agency2Id = a2!.id;

    const [m1, m2, c, adm] = await appDb
      .insert(users)
      .values([
        { phone: `097${Date.now().toString().slice(-6)}01`, fullName: "مدیر ۱" },
        { phone: `097${Date.now().toString().slice(-6)}02`, fullName: "مدیر ۲" },
        { phone: `097${Date.now().toString().slice(-6)}03`, fullName: "مشتری تست" },
        { phone: `097${Date.now().toString().slice(-6)}04`, fullName: "ادمین" },
      ])
      .returning();
    mgr1UserId = m1!.id;
    mgr2UserId = m2!.id;
    customerUserId = c!.id;
    adminUserId = adm!.id;

    await appDb.insert(agencyMembers).values([
      { agencyId: agency1Id, userId: mgr1UserId, role: "AGENCY_MANAGER" },
      { agencyId: agency2Id, userId: mgr2UserId, role: "AGENCY_MANAGER" },
    ]);
  });

  afterAll(async () => {
    await updateSystemSetting(appDb, {
      input: { key: "transfer_selective_fields_enabled", value: true },
      actorUserId: adminUserId,
    });
    await appClient.end({ timeout: 5 });
  });

  it("expires 24h SLA into NO_RESPONSE without auto-transferring to another agency", async () => {
    const sms = new MockSmsProvider();
    const submittedAt = new Date("2026-11-01T08:00:00Z");

    const submitted = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "CLIENT_REQUEST",
        dealTypeId,
        propertyTypeId,
        locationId,
        title: "تست عدم پاسخ ۲۴ ساعته",
        selectedAgencyId: agency1Id,
        selectedDuration: "7D",
        consentAccepted: true,
        payload: {},
        documentIds: [],
      },
      smsProvider: sms,
      now: submittedAt,
    });

    // Timer B MUST be NULL before formal ACCEPT
    expect(submitted.case.handlingStartedAt).toBeNull();
    expect(submitted.case.handlingExpiresAt).toBeNull();

    // Run jobs 24h + 1min later
    const after24h = new Date(submittedAt.getTime() + 24 * 3_600_000 + 60_000);
    await runScheduledJobs(appDb, { now: after24h, smsProvider: sms });

    const allCasesForReq = await withDbContext(
      appDb,
      { userId: customerUserId },
      async (tx) =>
        tx
          .select()
          .from(agencyRequestCases)
          .where(eq(agencyRequestCases.requestId, submitted.request.id))
    );

    // Still ONLY 1 case (NO auto-transfer!) and status is NO_RESPONSE
    expect(allCasesForReq).toHaveLength(1);
    expect(allCasesForReq[0]?.status).toBe("NO_RESPONSE");
    expect(allCasesForReq[0]?.operationalAccessRevokedAt).toBeInstanceOf(Date);
  });

  it("runs independent Jalali handling timer, 24h reminder once, expiry revocation, and customer renew/close", async () => {
    const sms = new MockSmsProvider();
    const tSubmit = new Date("2026-11-05T10:00:00Z");
    const tAccept = new Date("2026-11-05T18:00:00Z");

    const submitted = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId,
        propertyTypeId,
        locationId,
        title: "فایل تست تایمر ۳ روزه",
        selectedAgencyId: agency1Id,
        selectedDuration: "3D",
        consentAccepted: true,
        payload: {},
        documentIds: [],
      },
      smsProvider: sms,
      now: tSubmit,
    });

    const accepted = await respondToCaseByAgency(appDb, {
      ctx: { userId: mgr1UserId, agencyId: agency1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: agency1Id,
      actorUserId: mgr1UserId,
      caseId: submitted.case.id,
      input: { decision: "ACCEPT" },
      smsProvider: sms,
      now: tAccept,
    });

    // Starts STRICTLY at tAccept, NOT tSubmit
    expect(accepted.handlingStartedAt?.getTime()).toBe(tAccept.getTime());
    expect(accepted.handlingExpiresAt!.getTime() - tAccept.getTime()).toBe(3 * 86_400_000);

    // 23 hours before expiry -> fires reminder ONCE
    const tRemind = new Date(accepted.handlingExpiresAt!.getTime() - 23 * 3_600_000);
    await runScheduledJobs(appDb, { now: tRemind, smsProvider: sms });
    const [afterRemind1] = await withDbContext(
      appDb,
      { userId: customerUserId },
      async (tx) =>
        tx
          .select()
          .from(agencyRequestCases)
          .where(eq(agencyRequestCases.id, accepted.id))
    );
    expect(afterRemind1?.reminderSentAt).toBeInstanceOf(Date);
    const firstRemindTs = afterRemind1?.reminderSentAt?.getTime();

    await runScheduledJobs(appDb, {
      now: new Date(tRemind.getTime() + 60_000),
      smsProvider: sms,
    });
    const [afterRemind2] = await withDbContext(
      appDb,
      { userId: customerUserId },
      async (tx) =>
        tx
          .select()
          .from(agencyRequestCases)
          .where(eq(agencyRequestCases.id, accepted.id))
    );
    expect(afterRemind2?.reminderSentAt?.getTime()).toBe(firstRemindTs);

    // After expiry -> status EXPIRED and agency operational write blocked
    const tAfterExpiry = new Date(accepted.handlingExpiresAt!.getTime() + 60_000);
    await runScheduledJobs(appDb, { now: tAfterExpiry, smsProvider: sms });
    await expect(
      createInteraction(appDb, {
        ctx: { userId: mgr1UserId, agencyId: agency1Id, agencyRole: "AGENCY_MANAGER" },
        agencyId: agency1Id,
        actorUserId: mgr1UserId,
        input: { caseId: accepted.id, type: "CALL", summary: "تماس پس از انقضا" },
      })
    ).rejects.toThrow();

    // Customer RENEW restores ACTIVE_HANDLING cleanly, then CLOSE ends it
    const renewed = await customerRenewCase(appDb, {
      customerUserId,
      caseId: accepted.id,
      durationCode: "7D",
      smsProvider: sms,
      now: tAfterExpiry,
    });
    expect(renewed.status).toBe("ACTIVE_HANDLING");
    expect(renewed.operationalAccessRevokedAt).toBeNull();

    const closed = await customerCloseCase(appDb, {
      customerUserId,
      caseId: accepted.id,
      now: new Date(tAfterExpiry.getTime() + 60_000),
    });
    expect(closed.status).toBe("CLOSED_BY_CUSTOMER");
  });

  it("respects Central Admin transfer_selective_fields_enabled toggle ON and OFF during explicit transfer", async () => {
    const sms = new MockSmsProvider();

    // Seed two synthetic documents belonging to customer
    const [doc1, doc2] = await withDbContext(appDb, { isSystemJob: true }, async (tx) => {
      return tx
        .insert(documents)
        .values([
          {
            ownerUserId: customerUserId,
            category: "DEED",
            storageKey: `deed-1-${suffix}.pdf`,
            originalName: "deed1.pdf",
            mimeType: "application/pdf",
            sizeBytes: 100,
            sha256: "a".repeat(64),
            uploadedByUserId: customerUserId,
          },
          {
            ownerUserId: customerUserId,
            category: "PROPERTY_PHOTO",
            storageKey: `photo-1-${suffix}.jpg`,
            originalName: "photo1.jpg",
            mimeType: "image/jpeg",
            sizeBytes: 200,
            sha256: "b".repeat(64),
            uploadedByUserId: customerUserId,
          },
        ])
        .returning();
    });

    // Toggle ON -> ONLY checked doc1 & selected section transfer; old agency permission revoked
    await updateSystemSetting(appDb, {
      input: { key: "transfer_selective_fields_enabled", value: true },
      actorUserId: adminUserId,
    });

    const sub1 = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId,
        propertyTypeId,
        locationId,
        title: "تست انتقال انتخابی فعال",
        selectedAgencyId: agency1Id,
        selectedDuration: "1M",
        consentAccepted: true,
        payload: {},
        documentIds: [doc1!.id, doc2!.id],
      },
      smsProvider: sms,
    });

    const transferOn = await customerTransferCase(appDb, {
      customerUserId,
      caseId: sub1.case.id,
      input: {
        targetAgencyId: agency2Id,
        selectedSections: ["BASIC_INFO", "ATTACHMENTS"],
        selectedDocumentIds: [doc1!.id],
        consentConfirmed: true,
      },
      smsProvider: sms,
    });

    expect(transferOn.selectiveEnabled).toBe(true);
    expect(transferOn.history.selectiveTransferEnabledAtTime).toBe(true);
    expect(transferOn.history.transferredDocumentIdsJson).toEqual([doc1!.id]);

    const oldPerms = await appDb
      .select()
      .from(fileAccessPermissions)
      .where(eq(fileAccessPermissions.agencyId, agency1Id));
    expect(oldPerms.every((p) => p.revokedAt !== null)).toBe(true);

    // Toggle OFF -> ignores customer checkbox omission and transfers full default payload
    await updateSystemSetting(appDb, {
      input: { key: "transfer_selective_fields_enabled", value: false },
      actorUserId: adminUserId,
    });

    const sub2 = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId,
        propertyTypeId,
        locationId,
        title: "تست انتقال انتخابی غیرفعال",
        selectedAgencyId: agency1Id,
        selectedDuration: "1M",
        consentAccepted: true,
        payload: {},
        documentIds: [doc1!.id, doc2!.id],
      },
      smsProvider: sms,
    });

    const transferOff = await customerTransferCase(appDb, {
      customerUserId,
      caseId: sub2.case.id,
      input: {
        targetAgencyId: agency2Id,
        selectedSections: ["BASIC_INFO"], // should be overridden when admin toggle is OFF
        selectedDocumentIds: [doc1!.id],
        consentConfirmed: true,
      },
      smsProvider: sms,
    });

    expect(transferOff.selectiveEnabled).toBe(false);
    expect(transferOff.history.selectiveTransferEnabledAtTime).toBe(false);
    expect(transferOff.history.transferredDocumentIdsJson).toHaveLength(2);

    const histRows = await withDbContext(
      appDb,
      { userId: customerUserId },
      async (tx) =>
        tx
          .select()
          .from(caseTransferHistory)
          .where(eq(caseTransferHistory.toCaseId, transferOff.newCase.id))
    );
    expect(histRows).toHaveLength(1);
  });
});
