import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type AppDatabase } from "@/db";
import {
  accessLogs,
  agencies,
  agencyMembers,
  dealTypes,
  locations,
  propertyTypes,
  users,
} from "@/db/schema";
import { createAgencyCustomer } from "@/modules/customers/service";
import { createListing, listAgencyListings } from "@/modules/listings/service";
import { recomputeAgencyMatches } from "@/modules/matching/service";
import { createProperty } from "@/modules/properties/service";
import { LocalPrivateStorage } from "@/modules/storage/local";
import {
  authorizeAndReadDocument,
  buildSignedFileUrl,
  uploadPrivateDocument,
} from "@/modules/storage/service";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phase 2 — Independent Agency CRM, Matching & Private Storage", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  let tmpDir = "";
  let storage: LocalPrivateStorage;

  const suffix = Date.now().toString(36);
  let agencyAId = "";
  let agencyBId = "";
  let managerAUserId = "";
  let managerBUserId = "";
  let locationId = "";
  let saleDealId = "";
  let buyDealId = "";
  let rentDealId = "";
  let aptTypeId = "";

  beforeAll(async () => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "am-storage-test-"));
    storage = new LocalPrivateStorage(
      path.join(tmpDir, "private"),
      path.join(tmpDir, "public")
    );

    const [loc] = await appDb.select().from(locations).limit(1);
    const deals = await appDb.select().from(dealTypes);
    const [pt] = await appDb
      .select()
      .from(propertyTypes)
      .where(eq(propertyTypes.code, "APARTMENT"));
    locationId = loc!.id;
    saleDealId = deals.find((d) => d.code === "SALE")!.id;
    buyDealId = deals.find((d) => d.code === "BUY")!.id;
    rentDealId = deals.find((d) => d.code === "RENT")!.id;
    aptTypeId = pt!.id;

    const [aA, aB] = await appDb
      .insert(agencies)
      .values([
        { slug: `crm-a-${suffix}`, nameFa: "آژانس الف", status: "APPROVED" },
        { slug: `crm-b-${suffix}`, nameFa: "آژانس ب", status: "APPROVED" },
      ])
      .returning();
    agencyAId = aA!.id;
    agencyBId = aB!.id;

    const [uA, uB] = await appDb
      .insert(users)
      .values([
        { phone: `095${Date.now().toString().slice(-6)}01`, fullName: "مدیر الف" },
        { phone: `095${Date.now().toString().slice(-6)}02`, fullName: "مدیر ب" },
      ])
      .returning();
    managerAUserId = uA!.id;
    managerBUserId = uB!.id;

    await appDb.insert(agencyMembers).values([
      { agencyId: agencyAId, userId: managerAUserId, role: "AGENCY_MANAGER" },
      { agencyId: agencyBId, userId: managerBUserId, role: "AGENCY_MANAGER" },
    ]);
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("separates Property from Listing (1 property -> multiple offers) and matches strictly in-agency", async () => {
    const ctxA = {
      userId: managerAUserId,
      agencyId: agencyAId,
      agencyRole: "AGENCY_MANAGER" as const,
    };
    const ctxB = {
      userId: managerBUserId,
      agencyId: agencyBId,
      agencyRole: "AGENCY_MANAGER" as const,
    };

    const prop = await createProperty(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: managerAUserId,
      input: {
        propertyTypeId: aptTypeId,
        locationId,
        title: "آپارتمان ۱۱۰ متری مرکز شهر",
        areaSqm: 110,
        rooms: 2,
        owner: { fullName: "مالک نمونه", phone: "09110001122" },
      },
    });

    // Attach BOTH a SALE and a RENT listing to the exact same base Property (Article 48)
    const saleListing = await createListing(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: managerAUserId,
      input: {
        propertyId: prop.id,
        dealTypeId: saleDealId,
        fileCode: `S-${suffix}`,
        priceTotalToman: 3_000_000_000,
      },
    });
    const rentListing = await createListing(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: managerAUserId,
      input: {
        propertyId: prop.id,
        dealTypeId: rentDealId,
        fileCode: `R-${suffix}`,
        depositToman: 500_000_000,
        monthlyRentToman: 12_000_000,
      },
    });
    expect(saleListing.propertyId).toBe(rentListing.propertyId);

    // Agency A buyer within 15% tolerance matches saleListing; Agency B sees ZERO matches/listings
    await createAgencyCustomer(appDb, {
      ctx: ctxA,
      agencyId: agencyAId,
      actorUserId: managerAUserId,
      input: {
        fullName: "خریدار الف",
        phone: "09112223344",
        source: "WALK_IN",
        desiredDealTypeId: buyDealId,
        desiredPropertyTypeId: aptTypeId,
        desiredLocationIds: [locationId],
        maxBudgetToman: 2_800_000_000, // 3.0B is within +15% (3.22B)
        minAreaSqm: 100,
        maxAreaSqm: 120,
      },
    });

    const matchResA = await recomputeAgencyMatches(appDb, { ctx: ctxA, agencyId: agencyAId });
    expect(matchResA.matches.length).toBeGreaterThanOrEqual(1);
    expect(matchResA.matches[0]?.fileCode).toBe(`S-${suffix}`);

    const listB = await listAgencyListings(appDb, ctxB);
    expect(listB).toHaveLength(0);
    const matchResB = await recomputeAgencyMatches(appDb, { ctx: ctxB, agencyId: agencyBId });
    expect(matchResB.matches).toHaveLength(0);
  });

  it("enforces magic-byte validation, short-lived signed URLs, RBAC, and access_logs for private PDFs", async () => {
    // Reject spoofed file claiming to be PDF
    await expect(
      uploadPrivateDocument(appDb, {
        buffer: Buffer.from("not-a-real-pdf-content"),
        originalName: "fake.pdf",
        declaredMime: "application/pdf",
        category: "DEED",
        agencyId: agencyAId,
        uploadedByUserId: managerAUserId,
        storage,
      })
    ).rejects.toThrow();

    // Valid minimal PDF header
    const validPdf = Buffer.from("%PDF-1.4\n%test deed document\n%%EOF");
    const doc = await uploadPrivateDocument(appDb, {
      buffer: validPdf,
      originalName: "sanad.pdf",
      declaredMime: "application/pdf",
      category: "DEED",
      agencyId: agencyAId,
      uploadedByUserId: managerAUserId,
      storage,
    });

    const nowSec = Math.floor(Date.now() / 1000);
    const signedUrl = buildSignedFileUrl({
      fileId: doc.id,
      userId: managerAUserId,
      ttlSeconds: 300,
      nowEpochSec: nowSec,
    });
    const parsed = new URL(`http://localhost${signedUrl}`);
    const exp = Number(parsed.searchParams.get("exp"));
    const sig = parsed.searchParams.get("sig") ?? "";

    // Owner / manager A reads successfully & logs access
    const ok = await authorizeAndReadDocument(appDb, {
      fileId: doc.id,
      auth: {
        sessionId: "s",
        userId: managerAUserId,
        phone: "095",
        firstName: null,
        lastName: null,
        fullName: null,
        profileCompleted: true,
        roleCodes: ["AGENCY_MANAGER"],
        isCentralAdmin: false,
        activeAgencyId: agencyAId,
        memberships: [
          {
            memberId: "m",
            agencyId: agencyAId,
            agencySlug: "a",
            agencyNameFa: "a",
            agencyStatus: "APPROVED",
            isCentralDefault: false,
            role: "AGENCY_MANAGER",
          },
        ],
      },
      exp,
      sig,
      storage,
    });
    expect(ok.ok).toBe(true);

    const logs = await appDb
      .select()
      .from(accessLogs)
      .where(eq(accessLogs.resourceId, doc.id));
    expect(logs.length).toBeGreaterThanOrEqual(1);

    // Agency B manager rejected even if presenting stolen exp/sig!
    const denied = await authorizeAndReadDocument(appDb, {
      fileId: doc.id,
      auth: {
        sessionId: "s2",
        userId: managerBUserId,
        phone: "096",
        firstName: null,
        lastName: null,
        fullName: null,
        profileCompleted: true,
        roleCodes: ["AGENCY_MANAGER"],
        isCentralAdmin: false,
        activeAgencyId: agencyBId,
        memberships: [
          {
            memberId: "m2",
            agencyId: agencyBId,
            agencySlug: "b",
            agencyNameFa: "b",
            agencyStatus: "APPROVED",
            isCentralDefault: false,
            role: "AGENCY_MANAGER",
          },
        ],
      },
      exp,
      sig,
      storage,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.status).toBe(403);
  });
});
