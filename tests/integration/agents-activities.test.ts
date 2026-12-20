import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  assignmentHistory,
  dealTypes,
  locations,
  propertyTypes,
  users,
} from "@/db/schema";
import { createInteraction } from "@/modules/activities/service";
import {
  assignOrReassignCase,
  createOrInviteAgent,
  deactivateAgentWithHandover,
} from "@/modules/assignments/service";
import { createSession, resolveSessionByToken } from "@/modules/auth/session";
import {
  getCustomerCaseDetail,
  listAgencyCases,
  respondToCaseByAgency,
} from "@/modules/cases/service";
import { submitPublicRequest } from "@/modules/requests/service";
import { MockSmsProvider } from "@/modules/sms/provider";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phase 3 — Agent Assignment Isolation, Internal Notes & Deactivation Handover", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  const suffix = Date.now().toString(36);
  const mockSms = new MockSmsProvider();

  let agencyId = "";
  let managerUserId = "";
  let customerUserId = "";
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

    const [agency] = await appDb
      .insert(agencies)
      .values({ slug: `ag-p3-${suffix}`, nameFa: "آژانس فاز ۳", status: "APPROVED" })
      .returning();
    agencyId = agency!.id;

    const [mgr, cust] = await appDb
      .insert(users)
      .values([
        { phone: `096${Date.now().toString().slice(-6)}01`, fullName: "مدیر" },
        { phone: `096${Date.now().toString().slice(-6)}02`, fullName: "مشتری" },
      ])
      .returning();
    managerUserId = mgr!.id;
    customerUserId = cust!.id;

    await appDb
      .insert(agencyMembers)
      .values({ agencyId, userId: managerUserId, role: "AGENCY_MANAGER" });
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
  });

  it("hides INTERNAL_NOTE from customer, isolates agents, and revokes sessions + hands over on deactivation", async () => {
    const mgrCtx = {
      userId: managerUserId,
      agencyId,
      agencyRole: "AGENCY_MANAGER" as const,
    };

    const agent1 = await createOrInviteAgent(appDb, {
      agencyId,
      actorUserId: managerUserId,
      input: { phone: `096${Date.now().toString().slice(-6)}11`, fullName: "مشاور یک" },
    });
    const agent2 = await createOrInviteAgent(appDb, {
      agencyId,
      actorUserId: managerUserId,
      input: { phone: `096${Date.now().toString().slice(-6)}12`, fullName: "مشاور دو" },
    });

    const submitted = await submitPublicRequest(appDb, {
      customerUserId,
      input: {
        kind: "CLIENT_REQUEST",
        dealTypeId,
        propertyTypeId,
        locationId,
        title: "درخواست تست ارجاع مشاور",
        selectedAgencyId: agencyId,
        selectedDuration: "1M",
        consentAccepted: true,
        payload: {},
        documentIds: [],
      },
      smsProvider: mockSms,
    });

    await respondToCaseByAgency(appDb, {
      ctx: mgrCtx,
      agencyId,
      actorUserId: managerUserId,
      caseId: submitted.case.id,
      input: { decision: "ACCEPT" },
      smsProvider: mockSms,
    });

    await assignOrReassignCase(appDb, {
      ctx: mgrCtx,
      agencyId,
      actorUserId: managerUserId,
      input: { caseId: submitted.case.id, toMemberId: agent1.id, reason: "ارجاع اولیه" },
    });

    // Agent 1 sees the case; Agent 2 does NOT
    const a1Cases = await listAgencyCases(appDb, {
      userId: agent1.userId,
      agencyId,
      agencyRole: "AGENT",
    });
    const a2Cases = await listAgencyCases(appDb, {
      userId: agent2.userId,
      agencyId,
      agencyRole: "AGENT",
    });
    expect(a1Cases.map((c) => c.id)).toEqual([submitted.case.id]);
    expect(a2Cases).toHaveLength(0);

    // Agent 1 tries to log INTERNAL_NOTE marked visible=true -> forced to false!
    await createInteraction(appDb, {
      ctx: { userId: agent1.userId, agencyId, agencyRole: "AGENT" },
      agencyId,
      actorUserId: agent1.userId,
      input: {
        caseId: submitted.case.id,
        type: "INTERNAL_NOTE",
        summary: "یادداشت محرمانه داخلی دفتر",
        isVisibleToCustomer: true,
      },
    });
    await createInteraction(appDb, {
      ctx: { userId: agent1.userId, agencyId, agencyRole: "AGENT" },
      agencyId,
      actorUserId: agent1.userId,
      input: {
        caseId: submitted.case.id,
        type: "CALL",
        summary: "تماس با مشتری و هماهنگی بازدید",
        isVisibleToCustomer: true,
      },
    });

    const detail = await getCustomerCaseDetail(appDb, {
      customerUserId,
      caseId: submitted.case.id,
    });
    expect(detail?.history.some((h) => h.type === "INTERNAL_NOTE")).toBe(false);
    expect(detail?.history.some((h) => h.type === "CALL")).toBe(true);

    // Create active session for Agent 1, then deactivate with handover to Agent 2
    const agent1Session = await createSession(appDb, { userId: agent1.userId, activeAgencyId: agencyId });
    expect(await resolveSessionByToken(appDb, agent1Session.token)).not.toBeNull();

    const handover = await deactivateAgentWithHandover(appDb, {
      ctx: mgrCtx,
      agencyId,
      actorUserId: managerUserId,
      memberId: agent1.id,
      handoverToMemberId: agent2.id,
      reason: "خروج مشاور از دفتر",
    });
    expect(handover.handedOverCount).toBe(1);

    // Agent 1 session must be revoked immediately; Agent 2 now owns the case; full history preserved
    expect(await resolveSessionByToken(appDb, agent1Session.token)).toBeNull();
    const a2CasesAfter = await listAgencyCases(appDb, {
      userId: agent2.userId,
      agencyId,
      agencyRole: "AGENT",
    });
    expect(a2CasesAfter.map((c) => c.id)).toEqual([submitted.case.id]);

    const hist = await withDbContext(appDb, mgrCtx, async (tx) =>
      tx
        .select()
        .from(assignmentHistory)
        .where(eq(assignmentHistory.caseId, submitted.case.id))
    );
    expect(hist.map((h) => h.actionType)).toEqual(["ASSIGN", "DEACTIVATION_HANDOVER"]);
  });
});
