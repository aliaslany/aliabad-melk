import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  agencyRequestCases,
  dealTypes,
  documents,
  locationRequests,
  locations,
  propertyTypes,
  publicRequests,
  recordVersions,
  reviewActions,
  users,
} from "@/db/schema";
import { assignOrReassignCase } from "@/modules/assignments/service";
import {
  agencyArchiveCase,
  customerAddOrReplaceDocuments,
  customerArchiveCase,
  customerResubmitRevisedCase,
  customerSetHandlingDuration,
  getAgencyCaseDetail,
  respondToCaseByAgency,
} from "@/modules/cases/service";
import { createCaseEditVersion, reviewCaseEditVersion } from "@/modules/cases/versions";
import {
  createLocationRequest,
  reviewLocationRequest,
} from "@/modules/catalog/location-requests";
import { runScheduledJobs } from "@/modules/jobs/runner";
import {
  getDraftSubmission,
  saveDraftSubmission,
  submitPublicRequest,
} from "@/modules/requests/service";
import { updateSystemSetting } from "@/modules/settings/service";
import { MockSmsProvider } from "@/modules/sms/provider";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("v2 Flowchart Workflows, Versioning, Multi-Role Split & Location Governance (RLS)", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  const suffix = Date.now().toString(36);

  let agencyId = "";
  let mgrUserId = "";
  let agentUserId = "";
  let agentMemberId = "";
  let cust1UserId = "";
  let cust2UserId = "";
  let adminUserId = "";
  let locationId = "";
  let saleDealId = "";
  let buyDealId = "";
  let propTypeId = "";

  beforeAll(async () => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    const [loc] = await appDb.select().from(locations).limit(1);
    const dts = await appDb.select().from(dealTypes);
    const [pt] = await appDb.select().from(propertyTypes).limit(1);
    locationId = loc!.id;
    saleDealId = dts.find((d) => d.code === "SALE")?.id ?? dts[0]!.id;
    buyDealId = dts.find((d) => d.code === "BUY")?.id ?? dts[1]?.id ?? dts[0]!.id;
    propTypeId = pt!.id;

    const [ag] = await appDb
      .insert(agencies)
      .values({ slug: `v2-ag-${suffix}`, nameFa: "دفتر فلوچارت", status: "APPROVED" })
      .returning();
    agencyId = ag!.id;

    const phoneSeed = String(Math.floor(100000 + Math.random() * 899999));
    const [m, agt, c1, c2, adm] = await appDb
      .insert(users)
      .values([
        { phone: `096${phoneSeed}01`, fullName: "مدیر فلو" },
        { phone: `096${phoneSeed}02`, fullName: "مشاور فلو" },
        { phone: `096${phoneSeed}03`, fullName: "مشتری ۱" },
        { phone: `096${phoneSeed}04`, fullName: "مشتری ۲" },
        { phone: `096${phoneSeed}05`, fullName: "ادمین فلو" },
      ])
      .returning();
    mgrUserId = m!.id;
    agentUserId = agt!.id;
    cust1UserId = c1!.id;
    cust2UserId = c2!.id;
    adminUserId = adm!.id;

    const [, agtMem] = await appDb
      .insert(agencyMembers)
      .values([
        { agencyId, userId: mgrUserId, role: "AGENCY_MANAGER" },
        { agencyId, userId: agentUserId, role: "AGENT" },
      ])
      .returning();
    agentMemberId = agtMem!.id;

    await updateSystemSetting(appDb, {
      input: { key: "rejection_reason_mode", value: "required" },
      actorUserId: adminUserId,
    });
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
  });

  it("splits multi-role intake into independent cases where rejecting one never affects the other", async () => {
    const sms = new MockSmsProvider();
    const submitted = await submitPublicRequest(appDb, {
      customerUserId: cust1UserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId: saleDealId,
        roles: [
          { dealTypeId: saleDealId, kind: "PROPERTY_FILE" },
          { dealTypeId: buyDealId, kind: "CLIENT_REQUEST" },
        ],
        propertyTypeId: propTypeId,
        selectedAgencyId: agencyId,
        locationId,
        latitude: 36.909,
        longitude: 54.869,
        title: "تست چندجایگاهی",
        consentAccepted: true,
        requireMapPin: true,
      },
      smsProvider: sms,
    });

    expect(submitted.cases).toHaveLength(2);
    expect(submitted.submissionGroupId).toBeTruthy();
    const [caseA, caseB] = submitted.cases;
    expect(caseA!.request.trackingCode).not.toBe(caseB!.request.trackingCode);

    // Rejecting without reason MUST fail under required mode
    await expect(
      respondToCaseByAgency(appDb, {
        ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
        agencyId,
        actorUserId: mgrUserId,
        caseId: caseA!.case.id,
        input: { decision: "REJECT" },
        smsProvider: sms,
      })
    ).rejects.toThrow(/دلیل رد/);

    // Reject caseA with reason -> caseB remains untouched in PENDING_OFFICE_RESPONSE
    await respondToCaseByAgency(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: caseA!.case.id,
      input: { decision: "REJECT", rejectionReason: "خارج از محدوده کاری دفتر" },
      smsProvider: sms,
    });

    const [bAfter] = await withDbContext(appDb, { userId: cust1UserId }, async (tx) =>
      tx.select().from(agencyRequestCases).where(eq(agencyRequestCases.id, caseB!.case.id))
    );
    expect(bAfter?.status).toBe("PENDING_OFFICE_RESPONSE");
  });

  it("keeps DRAFT out of SLA expiry, handles NEEDS_REVISION loop, and starts Timer B only after post-approval duration choice", async () => {
    const sms = new MockSmsProvider();
    const t0 = new Date("2026-12-01T10:00:00Z");

    const [ownDoc, foreignDoc] = await withDbContext(appDb, { isSystemJob: true }, async (tx) =>
      tx
        .insert(documents)
        .values([
          {
            ownerUserId: cust1UserId,
            category: "PROPERTY_PHOTO",
            storageKey: `draft-own-${suffix}.jpg`,
            originalName: "own.jpg",
            mimeType: "image/jpeg",
            sizeBytes: 1234,
            sha256: "1".repeat(64),
            uploadedByUserId: cust1UserId,
          },
          {
            ownerUserId: cust2UserId,
            category: "DEED",
            storageKey: `draft-foreign-${suffix}.pdf`,
            originalName: "foreign.pdf",
            mimeType: "application/pdf",
            sizeBytes: 2345,
            sha256: "2".repeat(64),
            uploadedByUserId: cust2UserId,
          },
        ])
        .returning()
    );

    const draft = await saveDraftSubmission(appDb, {
      customerUserId: cust1UserId,
      input: {
        kind: "CLIENT_REQUEST",
        dealTypeId: saleDealId,
        roles: [
          { dealTypeId: saleDealId, kind: "PROPERTY_FILE" },
          { dealTypeId: buyDealId, kind: "CLIENT_REQUEST" },
        ],
        propertyTypeId: propTypeId,
        selectedAgencyId: agencyId,
        desiredLocationIds: [locationId],
        documentIds: [ownDoc!.id, foreignDoc!.id],
        exactAddress: "خیابان امام، پلاک ۱۲",
        ownerContact: "09110001234",
        payload: { hasBuilding: true },
        title: "پیش‌نویس تست",
      },
      now: t0,
    });
    expect(draft.case.status).toBe("DRAFT");
    expect(draft.case.responseDeadlineAt).toBeNull();

    // Job runner 48h later must NOT expire DRAFT
    await runScheduledJobs(appDb, {
      now: new Date(t0.getTime() + 48 * 3_600_000),
      smsProvider: sms,
    });
    const [draftCheck] = await withDbContext(appDb, { userId: cust1UserId }, async (tx) =>
      tx.select().from(agencyRequestCases).where(eq(agencyRequestCases.id, draft.case.id))
    );
    expect(draftCheck?.status).toBe("DRAFT");

    const loadedDraft = await getDraftSubmission(appDb, {
      customerUserId: cust1UserId,
      draftCaseId: draft.case.id,
    });
    expect(loadedDraft?.title).toBe("پیش‌نویس تست");
    expect(loadedDraft?.roles).toEqual([
      { dealTypeId: saleDealId, kind: "PROPERTY_FILE" },
      { dealTypeId: buyDealId, kind: "CLIENT_REQUEST" },
    ]);
    expect(loadedDraft?.desiredLocationIds).toEqual([locationId]);
    expect(loadedDraft?.documents.map((d) => d.id)).toEqual([ownDoc!.id]);
    expect(loadedDraft?.exactAddress).toBe("خیابان امام، پلاک ۱۲");
    expect(loadedDraft?.ownerContact).toBe("09110001234");
    expect(loadedDraft?.payload).toEqual({ hasBuilding: true });
    expect("_draftMeta" in (loadedDraft?.payload ?? {})).toBe(false);
    const foreignDraft = await getDraftSubmission(appDb, {
      customerUserId: cust2UserId,
      draftCaseId: draft.case.id,
    });
    expect(foreignDraft).toBeNull();

    // Finalize draft -> starts Timer A and strips internal _draftMeta
    const tSubmit = new Date("2026-12-02T08:00:00Z");
    const submitted = await submitPublicRequest(appDb, {
      customerUserId: cust1UserId,
      draftCaseId: draft.case.id,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId: saleDealId,
        propertyTypeId: propTypeId,
        locationId,
        latitude: 36.91,
        longitude: 54.87,
        title: "پرونده نهایی شده از پیش‌نویس",
        selectedAgencyId: agencyId,
        selectedDuration: null,
        consentAccepted: true,
        requireMapPin: true,
        payload: { hasBuilding: true, _draftMeta: { leaked: true } },
      },
      smsProvider: sms,
      now: tSubmit,
    });
    expect(submitted.case.status).toBe("PENDING_OFFICE_RESPONSE");
    expect(submitted.case.responseDeadlineAt).toBeInstanceOf(Date);
    expect("_draftMeta" in ((submitted.request.payloadJson ?? {}) as Record<string, unknown>)).toBe(false);

    // Replacing a document not linked to this case MUST be rejected server-side
    await expect(
      customerAddOrReplaceDocuments(appDb, {
        customerUserId: cust1UserId,
        caseId: submitted.case.id,
        input: {
          replaceDocumentId: foreignDoc!.id,
          replacementDocumentId: ownDoc!.id,
          addDocumentIds: [],
          sectionKey: "ATTACHMENTS",
        },
      })
    ).rejects.toThrow("متعلق به این پرونده نیست");

    // REQUEST_REVISION requires explanation
    await expect(
      respondToCaseByAgency(appDb, {
        ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
        agencyId,
        actorUserId: mgrUserId,
        caseId: submitted.case.id,
        input: { decision: "REQUEST_REVISION" },
        smsProvider: sms,
      })
    ).rejects.toThrow();

    const tRev = new Date("2026-12-02T10:00:00Z");
    const revised = await respondToCaseByAgency(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: submitted.case.id,
      input: { decision: "REQUEST_REVISION", revisionNote: "متراژ دقیق زمین درج شود." },
      smsProvider: sms,
      now: tRev,
    });
    expect(revised.status).toBe("NEEDS_REVISION");
    expect(revised.slaPausedAt).toBeInstanceOf(Date);

    // Customer resubmits -> restarts Timer A
    const tResub = new Date("2026-12-02T14:00:00Z");
    const resubmitted = await customerResubmitRevisedCase(appDb, {
      customerUserId: cust1UserId,
      caseId: submitted.case.id,
      input: { areaSqm: 250, note: "متراژ درج شد." },
      now: tResub,
    });
    expect(resubmitted.status).toBe("PENDING_OFFICE_RESPONSE");
    expect(resubmitted.slaPausedAt).toBeNull();
    expect(resubmitted.requestReceivedAt?.getTime()).toBe(tResub.getTime());

    // Office ACCEPTS (Option A: selectedDuration is NULL -> transitions to APPROVED awaiting duration!)
    const tAccept = new Date("2026-12-02T16:00:00Z");
    const approved = await respondToCaseByAgency(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: submitted.case.id,
      input: { decision: "ACCEPT" },
      smsProvider: sms,
      now: tAccept,
    });
    expect(approved.status).toBe("APPROVED");
    expect(approved.handlingExpiresAt).toBeNull();

    // Customer selects 7D -> transitions to ACTIVE_HANDLING anchored to tAccept
    const active = await customerSetHandlingDuration(appDb, {
      customerUserId: cust1UserId,
      caseId: submitted.case.id,
      durationCode: "7D",
      now: new Date("2026-12-02T18:00:00Z"),
    });
    expect(active.status).toBe("ACTIVE_HANDLING");
    expect(active.handlingStartedAt?.getTime()).toBe(tAccept.getTime());
    expect(active.handlingExpiresAt!.getTime() - tAccept.getTime()).toBe(7 * 86_400_000);

    // Versioning: assign agent, submit v2 edit -> MUST NOT overwrite active snapshot, agent CANNOT see pending v2
    await assignOrReassignCase(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      input: { caseId: active.id, toMemberId: agentMemberId },
    });

    const v2 = await createCaseEditVersion(appDb, {
      customerUserId: cust1UserId,
      caseId: active.id,
      input: { title: "عنوان جدید پیشنهادی v2", priceTotalToman: 9999000, changeSummary: "تغییر قیمت" },
      smsProvider: sms,
    });
    expect(v2.versionNumber).toBe(2);
    expect(v2.status).toBe("PENDING_REVIEW");

    const agentSeenVersions = await withDbContext(
      appDb,
      { userId: agentUserId, agencyId, agencyRole: "AGENT" },
      async (tx) => tx.select().from(recordVersions).where(eq(recordVersions.caseId, active.id))
    );
    expect(agentSeenVersions.every((v) => v.status === "APPROVED" && v.isCurrent)).toBe(true);

    // Reject v2 without reason blocked; reject with reason keeps v1 active
    await expect(
      reviewCaseEditVersion(appDb, {
        ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
        agencyId,
        actorUserId: mgrUserId,
        caseId: active.id,
        versionId: v2.id,
        input: { decision: "REJECT" },
        smsProvider: sms,
      })
    ).rejects.toThrow();

    await reviewCaseEditVersion(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: active.id,
      versionId: v2.id,
      input: { decision: "REJECT", reason: "قیمت نامتعارف است" },
      smsProvider: sms,
    });
    const [reqStillV1] = await appDb
      .select()
      .from(publicRequests)
      .where(eq(publicRequests.id, submitted.request.id));
    expect(reqStillV1?.title).toBe("پرونده نهایی شده از پیش‌نویس");

    // Submit v3 and APPROVE -> promotes v3 and updates public_requests
    const v3 = await createCaseEditVersion(appDb, {
      customerUserId: cust1UserId,
      caseId: active.id,
      input: { title: "عنوان تأییدشده v3", changeSummary: "اصلاح عنوان" },
      smsProvider: sms,
    });
    await reviewCaseEditVersion(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: active.id,
      versionId: v3.id,
      input: { decision: "APPROVE" },
      smsProvider: sms,
    });
    const [reqNowV3] = await appDb
      .select()
      .from(publicRequests)
      .where(eq(publicRequests.id, submitted.request.id));
    expect(reqNowV3?.title).toBe("عنوان تأییدشده v3");

    // review_actions MUST be append-only (UPDATE/DELETE denied for runtime role)
    await expect(
      withDbContext(appDb, { isSystemJob: true }, async (tx) =>
        tx.delete(reviewActions).where(eq(reviewActions.caseId, active.id))
      )
    ).rejects.toThrow();

    // Soft archive preserves history and revokes operational access
    const archived = await customerArchiveCase(appDb, {
      customerUserId: cust1UserId,
      caseId: active.id,
    });
    expect(archived.status).toBe("ARCHIVED");
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(archived.operationalAccessRevokedAt).toBeInstanceOf(Date);
  });

  it("isolates unapproved location_requests under RLS and publishes only after Central Admin approval", async () => {
    const reqLoc = await createLocationRequest(appDb, {
      requestedByUserId: cust1UserId,
      input: {
        requestedNameFa: `محله آزمایشی ${suffix}`,
        suggestedKind: "NEIGHBORHOOD",
        latitude: 36.912,
        longitude: 54.864,
      },
    });

    // Another customer CANNOT read cust1's pending location request
    const leaked = await withDbContext(appDb, { userId: cust2UserId }, async (tx) =>
      tx.select().from(locationRequests).where(eq(locationRequests.id, reqLoc.id))
    );
    expect(leaked).toHaveLength(0);

    // Central Admin approves -> creates official location in `locations`
    const reviewed = await reviewLocationRequest(appDb, {
      id: reqLoc.id,
      actorUserId: adminUserId,
      input: { decision: "APPROVE" },
    });
    expect(reviewed.location?.nameFa).toBe(`محله آزمایشی ${suffix}`);
    expect(reviewed.request.status).toBe("APPROVED");
  });

  it("supports agency detail inspection and agency soft-archive preserving history", async () => {
    const submitted = await submitPublicRequest(appDb, {
      customerUserId: cust1UserId,
      input: {
        kind: "PROPERTY_FILE",
        dealTypeId: saleDealId,
        propertyTypeId: propTypeId,
        selectedAgencyId: agencyId,
        locationId,
        latitude: 36.9089,
        longitude: 54.8689,
        title: "پرونده بررسی کامل دفتر",
        consentAccepted: true,
        requireMapPin: true,
      },
      smsProvider: new MockSmsProvider(),
    });

    const detail = await getAgencyCaseDetail(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: submitted.case.id,
    });
    expect(detail?.case.latitude).toBeCloseTo(36.9089, 4);
    expect(detail?.reviewActions.some((a) => a.actionType === "SUBMIT")).toBe(true);

    const archived = await agencyArchiveCase(appDb, {
      ctx: { userId: mgrUserId, agencyId, agencyRole: "AGENCY_MANAGER" },
      agencyId,
      actorUserId: mgrUserId,
      caseId: submitted.case.id,
      reason: "بایگانی پایان گردش",
    });
    expect(archived.status).toBe("ARCHIVED");
    expect(archived.operationalAccessRevokedAt).toBeInstanceOf(Date);

    await expect(
      customerAddOrReplaceDocuments(appDb, {
        customerUserId: cust1UserId,
        caseId: submitted.case.id,
        input: { addDocumentIds: [], sectionKey: "ATTACHMENTS" },
      })
    ).rejects.toThrow("امکان افزودن یا جایگزینی مستقیم فایل");
  });
});
