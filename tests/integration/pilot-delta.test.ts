import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyCustomers,
  agencyMembers,
  agencyRequestCases,
  agencySlugHistory,
  auditLogs,
  dealTypes,
  listings,
  locations,
  propertyTypes,
  reviewActions,
  users,
} from "@/db/schema";
import {
  applyForAgency,
  changeAgencySlug,
  getPublishedAgencyBySlugOrRedirect,
  listPublicAgencyListings,
  reviewPublicListingApproval,
  updateAgencyPublicProfileSchema,
} from "@/modules/agencies/service";
import { respondToCaseByAgency } from "@/modules/cases/service";
import { exportAgencyCrmData } from "@/modules/export/service";
import { runScheduledJobs } from "@/modules/jobs/runner";
import { createListing, updateListing } from "@/modules/listings/service";
import {
  createNotification,
  listUserNotifications,
  markNotificationRead,
} from "@/modules/notifications/service";
import { submitPublicRequest } from "@/modules/requests/service";
import { updateSystemSetting } from "@/modules/settings/service";
import { MockSmsProvider } from "@/modules/sms/provider";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Pilot Delta — Slug History, Public Listings, Notifications RLS, Approval/Revision Expiry & CRM Export", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  const suffix = Date.now().toString(36);
  const phoneSeed = Date.now().toString().slice(-6);

  let ag1Id = "";
  let ag1Slug = "";
  let ag2Id = "";
  let mgr1UserId = "";
  let mgr2UserId = "";
  let cust1UserId = "";
  let cust2UserId = "";
  let adminUserId = "";
  let locationId = "";
  let saleDealId = "";
  let propTypeId = "";

  beforeAll(async () => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    const [loc] = await appDb.select().from(locations).limit(1);
    const [dt] = await appDb.select().from(dealTypes);
    const [pt] = await appDb.select().from(propertyTypes).limit(1);
    locationId = loc!.id;
    saleDealId = dt!.id;
    propTypeId = pt!.id;

    ag1Slug = `pilot-ag1-${suffix}`;
    const [a1, a2] = await appDb
      .insert(agencies)
      .values([
        {
          slug: ag1Slug,
          nameFa: "دفتر پایلوت ۱",
          status: "APPROVED",
          isPublishedPublicly: true,
        },
        {
          slug: `pilot-ag2-${suffix}`,
          nameFa: "دفتر پایلوت ۲",
          status: "APPROVED",
          isPublishedPublicly: true,
        },
      ])
      .returning();
    ag1Id = a1!.id;
    ag2Id = a2!.id;

    const [m1, m2, c1, c2, adm] = await appDb
      .insert(users)
      .values([
        { phone: `095${phoneSeed}01`, fullName: "مدیر پایلوت ۱" },
        { phone: `095${phoneSeed}02`, fullName: "مدیر پایلوت ۲" },
        { phone: `095${phoneSeed}03`, fullName: "مشتری پایلوت ۱" },
        { phone: `095${phoneSeed}04`, fullName: "مشتری پایلوت ۲" },
        { phone: `095${phoneSeed}05`, fullName: "ادمین پایلوت" },
      ])
      .returning();
    mgr1UserId = m1!.id;
    mgr2UserId = m2!.id;
    cust1UserId = c1!.id;
    cust2UserId = c2!.id;
    adminUserId = adm!.id;

    await appDb.insert(agencyMembers).values([
      { agencyId: ag1Id, userId: mgr1UserId, role: "AGENCY_MANAGER" },
      { agencyId: ag2Id, userId: mgr2UserId, role: "AGENCY_MANAGER" },
    ]);
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
  });

  it("records immutable slug history, resolves redirects, and blocks slug recycling", async () => {
    const newSlug = `pilot-ag1-new-${suffix}`;
    await changeAgencySlug(appDb, {
      agencyId: ag1Id,
      newSlug,
      actorUserId: adminUserId,
    });

    const resolvedOld = await getPublishedAgencyBySlugOrRedirect(appDb, ag1Slug);
    expect(resolvedOld?.agency.id).toBe(ag1Id);
    expect(resolvedOld?.agency.slug).toBe(newSlug);
    expect(resolvedOld?.redirectedFromSlug).toBe(ag1Slug);

    // Recycling old slug into another agency application MUST fail
    await expect(
      applyForAgency(appDb, {
        applicantUserId: mgr2UserId,
        input: {
          nameFa: "دفتر جعلی",
          slug: ag1Slug,
          managerName: "مدیر جعلی",
        },
      })
    ).rejects.toThrow();

    // Recycling old slug via admin slug change on ag2 MUST fail
    await expect(
      changeAgencySlug(appDb, {
        agencyId: ag2Id,
        newSlug: ag1Slug,
        actorUserId: adminUserId,
      })
    ).rejects.toThrow();

    // Append-only grant enforcement on agency_slug_history
    await expect(
      appDb
        .update(agencySlugHistory)
        .set({ oldSlug: "tampered" })
        .where(eq(agencySlugHistory.oldSlug, ag1Slug))
    ).rejects.toThrow();

    // Malformed slugs rejected
    await expect(
      changeAgencySlug(appDb, { agencyId: ag2Id, newSlug: "---", actorUserId: adminUserId })
    ).rejects.toThrow();
    await expect(
      changeAgencySlug(appDb, { agencyId: ag2Id, newSlug: "-bad-slug", actorUserId: adminUserId })
    ).rejects.toThrow();

    // Partial lat/lng coordinates rejected
    expect(
      updateAgencyPublicProfileSchema.safeParse({ latitude: 36.9, longitude: null }).success
    ).toBe(false);
    expect(
      updateAgencyPublicProfileSchema.safeParse({ latitude: 36.9, longitude: 54.8 }).success
    ).toBe(true);
  });

  it("double-gates public agency listings and enforces strict public field allow-list", async () => {
    const created = await createListing(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      input: {
        dealTypeId: saleDealId,
        priceTotalToman: 5_000_000_000,
        description: "توضیح عمومی نمونه",
        internalNotes: "یادداشت بسیار محرمانه",
        newProperty: {
          propertyTypeId: propTypeId,
          locationId,
          title: "آپارتمان منتخب عمومی",
          areaSqm: 120,
          rooms: 2,
          exactAddress: "نشانی محرمانه پلاک ۴",
          owner: { fullName: "مالک خصوصی", phone: `094${phoneSeed}99` },
        },
      },
    });

    // Private by default
    expect(await listPublicAgencyListings(appDb, ag1Id)).toHaveLength(0);

    // Requested by agency, still PENDING_ADMIN -> not public yet
    await updateListing(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      listingId: created.id,
      input: { isPubliclyListed: true },
    });
    expect(await listPublicAgencyListings(appDb, ag1Id)).toHaveLength(0);

    // Approved by Central Admin -> visible with strictly allow-listed fields
    await reviewPublicListingApproval(appDb, {
      listingId: created.id,
      decision: "APPROVE",
      actorUserId: adminUserId,
    });
    const publicRows = await listPublicAgencyListings(appDb, ag1Id);
    expect(publicRows).toHaveLength(1);
    const pub = publicRows[0] as Record<string, unknown>;
    expect(pub.title).toBe("آپارتمان منتخب عمومی");
    expect("internalNotes" in pub).toBe(false);
    expect("exactAddress" in pub).toBe(false);
    expect("owner" in pub).toBe(false);
    expect("latitude" in pub).toBe(false);
    expect("longitude" in pub).toBe(false);

    // Non-ACTIVE listing cannot request public approval
    const negListing = await createListing(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      input: {
        dealTypeId: saleDealId,
        newProperty: {
          propertyTypeId: propTypeId,
          locationId,
          title: "فایل در حال مذاکره",
        },
      },
    });
    await expect(
      updateListing(appDb, {
        ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
        agencyId: ag1Id,
        actorUserId: mgr1UserId,
        listingId: negListing.id,
        input: { status: "NEGOTIATING", isPubliclyListed: true },
      })
    ).rejects.toThrow("فعال");

    // Stale approval race: withdrawn listing cannot be approved by Central Admin
    await updateListing(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      listingId: negListing.id,
      input: { status: "ACTIVE", isPubliclyListed: true },
    });
    await updateListing(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      listingId: negListing.id,
      input: { isPubliclyListed: false },
    });
    await expect(
      reviewPublicListingApproval(appDb, {
        listingId: negListing.id,
        decision: "APPROVE",
        actorUserId: adminUserId,
      })
    ).rejects.toThrow("تغییر کرده است");

    // Reminder >= expiry validation on system settings
    await expect(
      updateSystemSetting(appDb, {
        input: { key: "approved_duration_reminder_hours", value: 72 },
        actorUserId: adminUserId,
      })
    ).rejects.toThrow("کمتر");
  });

  it("isolates in-app notifications per user under FORCE ROW LEVEL SECURITY", async () => {
    const n1 = await createNotification(appDb, {
      userId: cust1UserId,
      agencyId: ag1Id,
      kind: "TEST_NOTICE",
      titleFa: "اعلان مشتری ۱",
      bodyFa: "متن محرمانه",
    });

    const c1Feed = await listUserNotifications(appDb, cust1UserId);
    const c2Feed = await listUserNotifications(appDb, cust2UserId);
    expect(c1Feed.items.some((i) => i.id === n1.id)).toBe(true);
    expect(c1Feed.unreadCount).toBeGreaterThanOrEqual(1);
    expect(c2Feed.items.some((i) => i.id === n1.id)).toBe(false);

    // User 2 cannot mark User 1's notification read
    expect(
      await markNotificationRead(appDb, { userId: cust2UserId, notificationId: n1.id })
    ).toBeNull();
    // User 1 can mark their own read
    expect(
      await markNotificationRead(appDb, { userId: cust1UserId, notificationId: n1.id })
    ).not.toBeNull();
  });

  it("auto-reminds and auto-archives idle APPROVED and NEEDS_REVISION cases", async () => {
    const sms = new MockSmsProvider();
    const t0 = new Date("2027-01-01T10:00:00Z");

    const approvedCase = await submitPublicRequest(appDb, {
      customerUserId: cust1UserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId: saleDealId,
        propertyTypeId: propTypeId,
        locationId,
        latitude: 36.91,
        longitude: 54.87,
        title: "تست انقضای تأییدشده",
        selectedAgencyId: ag1Id,
        selectedDuration: null,
        consentAccepted: true,
        requireMapPin: true,
      },
      smsProvider: sms,
      now: t0,
    });

    await respondToCaseByAgency(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      caseId: approvedCase.case.id,
      input: { decision: "ACCEPT" },
      smsProvider: sms,
      now: t0,
    });

    // At +25h: sends reminder once, keeps APPROVED
    const t25 = new Date(t0.getTime() + 25 * 3_600_000);
    const job1 = await runScheduledJobs(appDb, { now: t25, smsProvider: sms });
    expect(job1.approvalRemindedCount).toBeGreaterThanOrEqual(1);
    const job1Repeat = await runScheduledJobs(appDb, {
      now: new Date(t25.getTime() + 60_000),
      smsProvider: sms,
    });
    expect(job1Repeat.approvalRemindedCount).toBe(0);

    // At +73h: auto-archives APPROVED and appends review action
    const t73 = new Date(t0.getTime() + 73 * 3_600_000);
    await runScheduledJobs(appDb, { now: t73, smsProvider: sms });
    const [afterExp] = await withDbContext(appDb, { userId: cust1UserId }, async (tx) =>
      tx
        .select()
        .from(agencyRequestCases)
        .where(eq(agencyRequestCases.id, approvedCase.case.id))
    );
    expect(afterExp?.status).toBe("ARCHIVED");
    expect(afterExp?.operationalAccessRevokedAt).toBeInstanceOf(Date);
    const acts = await withDbContext(appDb, { userId: cust1UserId }, async (tx) =>
      tx.select().from(reviewActions).where(eq(reviewActions.caseId, approvedCase.case.id))
    );
    expect(acts.some((a) => a.actionType === "ARCHIVE" && a.actorRole === "SYSTEM")).toBe(true);

    // NEEDS_REVISION flow
    const revCase = await submitPublicRequest(appDb, {
      customerUserId: cust1UserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId: saleDealId,
        propertyTypeId: propTypeId,
        locationId,
        latitude: 36.91,
        longitude: 54.87,
        title: "تست انقضای نیازمند اصلاح",
        selectedAgencyId: ag1Id,
        selectedDuration: null,
        consentAccepted: true,
        requireMapPin: true,
      },
      smsProvider: sms,
      now: t73,
    });
    await respondToCaseByAgency(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      caseId: revCase.case.id,
      input: { decision: "REQUEST_REVISION", revisionNote: "متراژ را اصلاح کنید." },
      smsProvider: sms,
      now: t73,
    });
    const revRemindAt = new Date(t73.getTime() + 25 * 3_600_000);
    const rJob = await runScheduledJobs(appDb, { now: revRemindAt, smsProvider: sms });
    expect(rJob.revisionRemindedCount).toBeGreaterThanOrEqual(1);

    const revExpireAt = new Date(t73.getTime() + 170 * 3_600_000);
    await runScheduledJobs(appDb, { now: revExpireAt, smsProvider: sms });
    const [revAfter] = await withDbContext(appDb, { userId: cust1UserId }, async (tx) =>
      tx.select().from(agencyRequestCases).where(eq(agencyRequestCases.id, revCase.case.id))
    );
    expect(revAfter?.status).toBe("ARCHIVED");
  });

  it("exports strictly tenant-scoped CRM CSV with BOM, formula neutralization, and audit log", async () => {
    await withDbContext(
      appDb,
      { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      async (tx) => {
        await tx.insert(agencyCustomers).values({
          agencyId: ag1Id,
          fullName: "=مشتری تست ۱",
          phone: `093${phoneSeed}11`,
          source: "WALK_IN",
        });
      }
    );
    await withDbContext(
      appDb,
      { userId: mgr2UserId, agencyId: ag2Id, agencyRole: "AGENCY_MANAGER" },
      async (tx) => {
        await tx.insert(agencyCustomers).values({
          agencyId: ag2Id,
          fullName: "مشتری محرمانه دفتر ۲",
          phone: `093${phoneSeed}22`,
          source: "WALK_IN",
        });
      }
    );

    const exported = await exportAgencyCrmData(appDb, {
      ctx: { userId: mgr1UserId, agencyId: ag1Id, agencyRole: "AGENCY_MANAGER" },
      agencyId: ag1Id,
      actorUserId: mgr1UserId,
      dataset: "customers",
      format: "csv",
    });

    expect(exported.body.startsWith("\uFEFF")).toBe(true);
    expect(exported.body).toContain("'=مشتری تست ۱");
    expect(exported.body).not.toContain("مشتری محرمانه دفتر ۲");

    const logs = await withDbContext(appDb, { isSystemJob: true }, async (tx) =>
      tx
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.agencyId, ag1Id))
    );
    expect(logs.some((l) => l.action === "AGENCY_CRM_EXPORTED")).toBe(true);
  });
});
