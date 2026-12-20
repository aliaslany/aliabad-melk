import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyCustomers,
  agencyMembers,
  agencyRequestCases,
  assignments,
  auditLogs,
  dealTypes,
  listings,
  locations,
  properties,
  propertyTypes,
  publicRequests,
  users,
} from "@/db/schema";
import { computeResponseDeadline } from "@/lib/timers";

const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ?? "postgres://localhost:5432/aliabadmelk_test";
const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("PostgreSQL RLS Multi-Tenant & Agent Isolation (NOBYPASSRLS)", () => {
  let adminClient: ReturnType<typeof createDb>["client"];
  let adminDb: AppDatabase;
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;

  const ids = {
    centralAgencyId: "",
    agencyAId: "",
    agencyBId: "",
    managerAUserId: "",
    agentA1UserId: "",
    agentA1MemberId: "",
    agentA2UserId: "",
    agentA2MemberId: "",
    managerBUserId: "",
    customer1UserId: "",
    customer2UserId: "",
    listingAId: "",
    listingBId: "",
    customerRecAId: "",
    customerRecBId: "",
    caseA1Id: "",
    caseA2Id: "",
    caseBId: "",
    auditLogId: "",
  };

  beforeAll(async () => {
    ({ client: adminClient, db: adminDb } = createDb(MIGRATION_URL, 2));
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));

    const suffix = Date.now().toString(36);
    const [loc] = await adminDb.select().from(locations).limit(1);
    const [dt] = await adminDb.select().from(dealTypes).limit(1);
    const [pt] = await adminDb.select().from(propertyTypes).limit(1);
    const [central] = await adminDb
      .select()
      .from(agencies)
      .where(eq(agencies.isCentralDefault, true));
    if (!loc || !dt || !pt || !central) {
      throw new Error("Test database must be seeded before running RLS tests.");
    }
    ids.centralAgencyId = central.id;

    // Create two isolated agencies + users
    const [agencyA] = await adminDb
      .insert(agencies)
      .values({ slug: `rls-a-${suffix}`, nameFa: "دفتر تست الف", status: "APPROVED" })
      .returning();
    const [agencyB] = await adminDb
      .insert(agencies)
      .values({ slug: `rls-b-${suffix}`, nameFa: "دفتر تست ب", status: "APPROVED" })
      .returning();
    ids.agencyAId = agencyA!.id;
    ids.agencyBId = agencyB!.id;

    const insertedUsers = await adminDb
      .insert(users)
      .values([
        { phone: `09990001${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "1"), fullName: "مدیر الف" },
        { phone: `09990002${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "2"), fullName: "مشاور ۱" },
        { phone: `09990003${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "3"), fullName: "مشاور ۲" },
        { phone: `09990004${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "4"), fullName: "مدیر ب" },
        { phone: `09990005${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "5"), fullName: "مشتری ۱" },
        { phone: `09990006${suffix.slice(-3)}`.slice(0, 11).padEnd(11, "6"), fullName: "مشتری ۲" },
      ])
      .returning();
    ids.managerAUserId = insertedUsers[0]!.id;
    ids.agentA1UserId = insertedUsers[1]!.id;
    ids.agentA2UserId = insertedUsers[2]!.id;
    ids.managerBUserId = insertedUsers[3]!.id;
    ids.customer1UserId = insertedUsers[4]!.id;
    ids.customer2UserId = insertedUsers[5]!.id;

    const [mA, mA1, mA2] = await adminDb
      .insert(agencyMembers)
      .values([
        { agencyId: ids.agencyAId, userId: ids.managerAUserId, role: "AGENCY_MANAGER" },
        { agencyId: ids.agencyAId, userId: ids.agentA1UserId, role: "AGENT" },
        { agencyId: ids.agencyAId, userId: ids.agentA2UserId, role: "AGENT" },
      ])
      .returning();
    void mA;
    ids.agentA1MemberId = mA1!.id;
    ids.agentA2MemberId = mA2!.id;

    await adminDb
      .insert(agencyMembers)
      .values({ agencyId: ids.agencyBId, userId: ids.managerBUserId, role: "AGENCY_MANAGER" });

    // Properties & Listings in Agency A and Agency B (Property != Listing)
    const [propA] = await adminDb
      .insert(properties)
      .values({ agencyId: ids.agencyAId, propertyTypeId: pt.id, locationId: loc.id, title: "ملک خصوصی الف" })
      .returning();
    const [propB] = await adminDb
      .insert(properties)
      .values({ agencyId: ids.agencyBId, propertyTypeId: pt.id, locationId: loc.id, title: "ملک خصوصی ب" })
      .returning();

    const [listA] = await adminDb
      .insert(listings)
      .values({ agencyId: ids.agencyAId, propertyId: propA!.id, fileCode: `A-${suffix}`, dealTypeId: dt.id })
      .returning();
    const [listB] = await adminDb
      .insert(listings)
      .values({ agencyId: ids.agencyBId, propertyId: propB!.id, fileCode: `B-${suffix}`, dealTypeId: dt.id })
      .returning();
    ids.listingAId = listA!.id;
    ids.listingBId = listB!.id;

    const [custA] = await adminDb
      .insert(agencyCustomers)
      .values({ agencyId: ids.agencyAId, fullName: "مشتری بانک الف", phone: "09120000001" })
      .returning();
    const [custB] = await adminDb
      .insert(agencyCustomers)
      .values({ agencyId: ids.agencyBId, fullName: "مشتری بانک ب", phone: "09120000002" })
      .returning();
    ids.customerRecAId = custA!.id;
    ids.customerRecBId = custB!.id;

    // Public requests & cases
    const now = new Date();
    const deadline = computeResponseDeadline(now);
    const [req1] = await adminDb
      .insert(publicRequests)
      .values({
        customerUserId: ids.customer1UserId,
        trackingCode: `TRK1-${suffix}`,
        kind: "CLIENT_REQUEST",
        dealTypeId: dt.id,
        propertyTypeId: pt.id,
        locationId: loc.id,
        title: "درخواست مشتری ۱",
        selectedDuration: "1M",
        consentAcceptedAt: now,
      })
      .returning();
    const [req2] = await adminDb
      .insert(publicRequests)
      .values({
        customerUserId: ids.customer2UserId,
        trackingCode: `TRK2-${suffix}`,
        kind: "CLIENT_REQUEST",
        dealTypeId: dt.id,
        propertyTypeId: pt.id,
        locationId: loc.id,
        title: "درخواست مشتری ۲",
        selectedDuration: "7D",
        consentAcceptedAt: now,
      })
      .returning();

    const [cA1] = await adminDb
      .insert(agencyRequestCases)
      .values({
        requestId: req1!.id,
        agencyId: ids.agencyAId,
        customerUserId: ids.customer1UserId,
        status: "ACTIVE_HANDLING",
        requestReceivedAt: now,
        responseDeadlineAt: deadline,
        officeResponseStatus: "ACCEPTED",
        officeRespondedAt: now,
        selectedDuration: "1M",
        handlingStartedAt: now,
        handlingExpiresAt: new Date(now.getTime() + 30 * 86_400_000),
      })
      .returning();
    const [cA2] = await adminDb
      .insert(agencyRequestCases)
      .values({
        requestId: req2!.id,
        agencyId: ids.agencyAId,
        customerUserId: ids.customer2UserId,
        status: "ACTIVE_HANDLING",
        requestReceivedAt: now,
        responseDeadlineAt: deadline,
        officeResponseStatus: "ACCEPTED",
        officeRespondedAt: now,
        selectedDuration: "7D",
        handlingStartedAt: now,
        handlingExpiresAt: new Date(now.getTime() + 7 * 86_400_000),
      })
      .returning();
    const [cB] = await adminDb
      .insert(agencyRequestCases)
      .values({
        requestId: req2!.id,
        agencyId: ids.agencyBId,
        customerUserId: ids.customer2UserId,
        status: "PENDING_OFFICE_RESPONSE",
        requestReceivedAt: now,
        responseDeadlineAt: deadline,
        selectedDuration: "7D",
      })
      .returning();
    ids.caseA1Id = cA1!.id;
    ids.caseA2Id = cA2!.id;
    ids.caseBId = cB!.id;

    // Assign Case A1 -> Agent 1, Case A2 -> Agent 2
    await adminDb.insert(assignments).values([
      {
        agencyId: ids.agencyAId,
        caseId: ids.caseA1Id,
        assignedToMemberId: ids.agentA1MemberId,
        assignedToUserId: ids.agentA1UserId,
        assignedByUserId: ids.managerAUserId,
      },
      {
        agencyId: ids.agencyAId,
        caseId: ids.caseA2Id,
        assignedToMemberId: ids.agentA2MemberId,
        assignedToUserId: ids.agentA2UserId,
        assignedByUserId: ids.managerAUserId,
      },
    ]);

    const [logRow] = await adminDb
      .insert(auditLogs)
      .values({
        actorUserId: ids.managerAUserId,
        agencyId: ids.agencyAId,
        action: "RLS_TEST_SEED",
        entityType: "agency",
        entityId: ids.agencyAId,
      })
      .returning();
    ids.auditLogId = logRow!.id;
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
    await adminClient.end({ timeout: 5 });
  });

  it("blocks Agency A manager from seeing Agency B listings, customers, and cases", async () => {
    const result = await withDbContext(
      appDb,
      {
        userId: ids.managerAUserId,
        agencyId: ids.agencyAId,
        agencyRole: "AGENCY_MANAGER",
      },
      async (tx) => ({
        listings: await tx.select().from(listings),
        customers: await tx.select().from(agencyCustomers),
        cases: await tx.select().from(agencyRequestCases),
      })
    );

    expect(result.listings.map((l) => l.id)).toContain(ids.listingAId);
    expect(result.listings.map((l) => l.id)).not.toContain(ids.listingBId);
    expect(result.customers.map((c) => c.id)).toContain(ids.customerRecAId);
    expect(result.customers.map((c) => c.id)).not.toContain(ids.customerRecBId);
    expect(result.cases.map((c) => c.id)).not.toContain(ids.caseBId);
  });

  it("restricts Agent 1 strictly to assigned Case A1 (no office banks, no Agent 2 case)", async () => {
    const result = await withDbContext(
      appDb,
      {
        userId: ids.agentA1UserId,
        agencyId: ids.agencyAId,
        agencyRole: "AGENT",
      },
      async (tx) => ({
        listings: await tx.select().from(listings),
        customers: await tx.select().from(agencyCustomers),
        cases: await tx.select().from(agencyRequestCases),
      })
    );

    expect(result.listings).toHaveLength(0);
    expect(result.customers).toHaveLength(0);
    expect(result.cases.map((c) => c.id)).toEqual([ids.caseA1Id]);
  });

  it("prevents Agent 1 from self-assigning Case A2", async () => {
    await expect(
      withDbContext(
        appDb,
        {
          userId: ids.agentA1UserId,
          agencyId: ids.agencyAId,
          agencyRole: "AGENT",
        },
        async (tx) => {
          await tx.insert(assignments).values({
            agencyId: ids.agencyAId,
            caseId: ids.caseA2Id,
            assignedToMemberId: ids.agentA1MemberId,
            assignedToUserId: ids.agentA1UserId,
            assignedByUserId: ids.agentA1UserId,
          });
        }
      )
    ).rejects.toThrow();
  });

  it("restricts Customer 1 strictly to Customer 1 cases", async () => {
    const cases = await withDbContext(
      appDb,
      { userId: ids.customer1UserId },
      async (tx) => tx.select().from(agencyRequestCases)
    );
    expect(cases.map((c) => c.id)).toEqual([ids.caseA1Id]);
  });

  it("prevents Central Admin from reading Agency A private listings without break-glass", async () => {
    const normalRead = await withDbContext(
      appDb,
      { userId: ids.managerAUserId, isCentralAdmin: true, isBreakGlass: false },
      async (tx) => tx.select().from(listings)
    );
    expect(normalRead.map((l) => l.id)).not.toContain(ids.listingAId);

    const breakGlassRead = await withDbContext(
      appDb,
      { userId: ids.managerAUserId, isCentralAdmin: true, isBreakGlass: true },
      async (tx) => tx.select().from(listings)
    );
    expect(breakGlassRead.map((l) => l.id)).toContain(ids.listingAId);
  });

  it("enforces append-only audit_logs for runtime role", async () => {
    await expect(
      appDb.execute(sql`DELETE FROM audit_logs WHERE id = ${ids.auditLogId}::uuid`)
    ).rejects.toThrow();
    await expect(
      appDb.execute(
        sql`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ${ids.auditLogId}::uuid`
      )
    ).rejects.toThrow();
  });
});
