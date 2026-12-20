import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type AppDatabase } from "@/db";
import {
  accessLogs,
  agencies,
  agencyMembers,
  auditLogs,
  dealTypes,
  locations,
  propertyTypes,
  users,
} from "@/db/schema";
import { breakGlassReadCase } from "@/modules/admin/break-glass";
import { createAgencyCustomer } from "@/modules/customers/service";
import { recordCommission, recordTransaction } from "@/modules/finance/service";
import { createListing } from "@/modules/listings/service";
import { getAgencyDashboardStats, getCentralAdminStats } from "@/modules/reports/service";
import { submitPublicRequest } from "@/modules/requests/service";
import { sendAgencyBulkSms } from "@/modules/sms/bulk";
import { MockSmsProvider } from "@/modules/sms/provider";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phases 5 & 6 — Bulk SMS, Dedup, Opt-Out, Finance Guards, KPIs & Break-Glass Audit", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  const suffix = Date.now().toString(36);

  let agencyAId = "";
  let agencyBId = "";
  let mgrAUserId = "";
  let mgrBUserId = "";
  let customerUserId = "";
  let adminUserId = "";
  let locationId = "";
  let saleDealId = "";
  let aptTypeId = "";

  beforeAll(async () => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    const [loc] = await appDb.select().from(locations).limit(1);
    const [dt] = await appDb.select().from(dealTypes).where(eq(dealTypes.code, "SALE"));
    const [pt] = await appDb.select().from(propertyTypes).where(eq(propertyTypes.code, "APARTMENT"));
    locationId = loc!.id;
    saleDealId = dt!.id;
    aptTypeId = pt!.id;

    const [aA, aB] = await appDb
      .insert(agencies)
      .values([
        { slug: `sms-a-${suffix}`, nameFa: "آژانس پیامک الف", status: "APPROVED" },
        { slug: `sms-b-${suffix}`, nameFa: "آژانس پیامک ب", status: "APPROVED" },
      ])
      .returning();
    agencyAId = aA!.id;
    agencyBId = aB!.id;

    const [mA, mB, cust, adm] = await appDb
      .insert(users)
      .values([
        { phone: `098${Date.now().toString().slice(-6)}01`, fullName: "مدیر الف" },
        { phone: `098${Date.now().toString().slice(-6)}02`, fullName: "مدیر ب" },
        { phone: `098${Date.now().toString().slice(-6)}03`, fullName: "مشتری" },
        { phone: `098${Date.now().toString().slice(-6)}04`, fullName: "ادمین" },
      ])
      .returning();
    mgrAUserId = mA!.id;
    mgrBUserId = mB!.id;
    customerUserId = cust!.id;
    adminUserId = adm!.id;

    await appDb.insert(agencyMembers).values([
      { agencyId: agencyAId, userId: mgrAUserId, role: "AGENCY_MANAGER" },
      { agencyId: agencyBId, userId: mgrBUserId, role: "AGENCY_MANAGER" },
    ]);
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
  });

  it("skips opt-out & duplicate bulk SMS and blocks cross-agency customer IDs", async () => {
    const ctxA = { userId: mgrAUserId, agencyId: agencyAId, agencyRole: "AGENCY_MANAGER" as const };
    const ctxB = { userId: mgrBUserId, agencyId: agencyBId, agencyRole: "AGENCY_MANAGER" as const };
    const mock = new MockSmsProvider();

    const listing = await createListing(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: {
        dealTypeId: saleDealId,
        fileCode: `SM-${suffix}`,
        priceTotalToman: 2_500_000_000,
        newProperty: { propertyTypeId: aptTypeId, locationId, title: "ملک پیامکی" },
      },
    });

    const cOptIn = await createAgencyCustomer(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: { fullName: "گیرنده مجاز", phone: "09115550001", source: "WALK_IN", smsOptOut: false },
    });
    const cOptOut = await createAgencyCustomer(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: { fullName: "لغو کرده", phone: "09115550002", source: "WALK_IN", smsOptOut: true },
    });
    const cOtherAgency = await createAgencyCustomer(appDb, {
      ctx: ctxB,
      agencyId: agencyBId,
      actorUserId: mgrBUserId,
      input: { fullName: "مشتری دفتر ب", phone: "09115550003", source: "WALK_IN" },
    });

    // Cross-agency customer ID rejected
    await expect(
      sendAgencyBulkSms(appDb, {
        ctx: ctxA,
        agencyId: agencyAId,
        actorUserId: mgrAUserId,
        input: {
          listingIds: [listing.id],
          customerIds: [cOtherAgency.id],
          messageText: "پیشنهاد فایل جدید ویژه شما",
        },
        provider: mock,
      })
    ).rejects.toThrow(/متعلق به این دفتر نیست/);

    // First send: 1 sent, 1 skipped opt-out
    const first = await sendAgencyBulkSms(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: {
        listingIds: [listing.id],
        customerIds: [cOptIn.id, cOptOut.id],
        messageText: "فایل جدید آپارتمان مناسب بودجه شما ثبت شد.",
      },
      provider: mock,
      now: new Date("2026-12-20T10:00:00Z"),
    });
    expect(first.sentCount).toBe(1);
    expect(first.skippedOptOut).toBe(1);

    // Repeat same day: deduplicated!
    const second = await sendAgencyBulkSms(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: {
        listingIds: [listing.id],
        customerIds: [cOptIn.id],
        messageText: "فایل جدید آپارتمان مناسب بودجه شما ثبت شد.",
      },
      provider: mock,
      now: new Date("2026-12-20T12:00:00Z"),
    });
    expect(second.sentCount).toBe(0);
    expect(second.skippedDup).toBe(1);
  });

  it("blocks CENTRAL_REFERRAL_FEE while disabled, computes KPIs, and permanently audits break-glass reads", async () => {
    const ctxA = { userId: mgrAUserId, agencyId: agencyAId, agencyRole: "AGENCY_MANAGER" as const };
    const tx = await recordTransaction(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: {
        dealAmountToman: 5_000_000_000,
        contractDate: "2026-12-20T10:00:00Z",
        notes: "معامله تستی",
      },
    });

    await expect(
      recordCommission(appDb, {
        ctx: ctxA,
        agencyId: agencyAId,
        actorUserId: mgrAUserId,
        input: { transactionId: tx.id, kind: "CENTRAL_REFERRAL_FEE", amountToman: 15_000_000 },
      })
    ).rejects.toThrow(/غیرفعال/);

    const agComm = await recordCommission(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: mgrAUserId,
      input: { transactionId: tx.id, kind: "AGENCY_COMMISSION", amountToman: 50_000_000 },
    });
    expect(agComm.amountToman).toBe(50_000_000);

    const agStats = await getAgencyDashboardStats(appDb, ctxA);
    expect(agStats.dealsCount).toBe(1);
    expect(agStats.commissionTotalToman).toBe(50_000_000);

    const centralStats = await getCentralAdminStats(appDb);
    expect(centralStats.approvedAgencies).toBeGreaterThanOrEqual(2);

    // Break-glass read writes to BOTH access_logs and audit_logs
    const sub = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "CLIENT_REQUEST",
        dealTypeId: saleDealId,
        propertyTypeId: aptTypeId,
        locationId,
        title: "پرونده برای تست Break-Glass",
        selectedAgencyId: agencyAId,
        selectedDuration: "1M",
        consentAccepted: true,
        payload: {},
        documentIds: [],
      },
      smsProvider: new MockSmsProvider(),
    });

    const bg = await breakGlassReadCase(appDb, {
      actorUserId: adminUserId,
      input: {
        caseId: sub.case.id,
        justification: "بررسی شکایت رسمی ثبت‌شده توسط مشتری",
      },
    });
    expect(bg.id).toBe(sub.case.id);

    const acc = await appDb
      .select()
      .from(accessLogs)
      .where(eq(accessLogs.resourceId, sub.case.id));
    expect(acc.some((r) => r.isBreakGlass)).toBe(true);

    const aud = await appDb
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, sub.case.id));
    expect(aud.some((r) => r.action === "BREAK_GLASS_CASE_READ")).toBe(true);
  });
});
