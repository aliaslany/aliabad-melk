import { desc, eq, isNull } from "drizzle-orm";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { agencyCustomers, dealTypes, listings, matches, properties } from "@/db/schema";

export type MatchCandidate = {
  listingId: string;
  listingDealCode: string;
  propertyTypeId: string;
  locationId: string;
  priceTotalToman: number | null;
  monthlyRentToman: number | null;
  areaSqm: number | null;
};

export type CustomerCriteria = {
  customerId: string;
  desiredDealCode: string | null;
  desiredPropertyTypeId: string | null;
  desiredLocationIds: string[];
  minBudgetToman: number | null;
  maxBudgetToman: number | null;
  minRentToman: number | null;
  maxRentToman: number | null;
  minAreaSqm: number | null;
  maxAreaSqm: number | null;
};

/**
 * Pure deterministic matcher with 15% tolerance band on budget and area.
 * Designed with a clean interface so advanced scoring/geo modules can plug in later.
 */
export function computeMatchScore(
  listing: MatchCandidate,
  customer: CustomerCriteria
): { matched: boolean; score: number; breakdown: Record<string, string | number> } {
  // Deal compatibility: SALE<->BUY, PRESALE<->PREBUY, or exact match
  if (customer.desiredDealCode) {
    const pairOk =
      listing.listingDealCode === customer.desiredDealCode ||
      (listing.listingDealCode === "SALE" && customer.desiredDealCode === "BUY") ||
      (listing.listingDealCode === "PRESALE" && customer.desiredDealCode === "PREBUY");
    if (!pairOk) {
      return { matched: false, score: 0, breakdown: { deal: "mismatch" } };
    }
  }

  // Property type must match if specified
  if (
    customer.desiredPropertyTypeId &&
    customer.desiredPropertyTypeId !== listing.propertyTypeId
  ) {
    return { matched: false, score: 0, breakdown: { propertyType: "mismatch" } };
  }

  let score = 40;
  const breakdown: Record<string, string | number> = { deal: "ok", propertyType: "ok" };

  // Location check (20 pts)
  if (customer.desiredLocationIds.length > 0) {
    if (customer.desiredLocationIds.includes(listing.locationId)) {
      score += 20;
      breakdown.location = 20;
    } else {
      breakdown.location = 0;
    }
  } else {
    score += 10;
    breakdown.location = 10;
  }

  // Budget / price with 15% tolerance (25 pts)
  const price = listing.priceTotalToman;
  if (price && (customer.minBudgetToman || customer.maxBudgetToman)) {
    const min = customer.minBudgetToman ? customer.minBudgetToman * 0.85 : 0;
    const max = customer.maxBudgetToman ? customer.maxBudgetToman * 1.15 : Number.MAX_SAFE_INTEGER;
    if (price < min || price > max) {
      return { matched: false, score: 0, breakdown: { ...breakdown, price: "out_of_tolerance" } };
    }
    const exactOk =
      (!customer.minBudgetToman || price >= customer.minBudgetToman) &&
      (!customer.maxBudgetToman || price <= customer.maxBudgetToman);
    score += exactOk ? 25 : 15;
    breakdown.price = exactOk ? 25 : 15;
  } else {
    score += 15;
    breakdown.price = 15;
  }

  // Area with 15% tolerance (15 pts)
  const area = listing.areaSqm;
  if (area && (customer.minAreaSqm || customer.maxAreaSqm)) {
    const min = customer.minAreaSqm ? customer.minAreaSqm * 0.85 : 0;
    const max = customer.maxAreaSqm ? customer.maxAreaSqm * 1.15 : Number.MAX_SAFE_INTEGER;
    if (area < min || area > max) {
      return { matched: false, score: 0, breakdown: { ...breakdown, area: "out_of_tolerance" } };
    }
    const exactOk =
      (!customer.minAreaSqm || area >= customer.minAreaSqm) &&
      (!customer.maxAreaSqm || area <= customer.maxAreaSqm);
    score += exactOk ? 15 : 8;
    breakdown.area = exactOk ? 15 : 8;
  } else {
    score += 10;
    breakdown.area = 10;
  }

  return { matched: score >= 60, score: Math.min(100, score), breakdown };
}

/**
 * Recomputes matches strictly within a single agency (enforced by PostgreSQL RLS).
 */
export async function recomputeAgencyMatches(
  db: AppDatabase,
  params: { ctx: DbContext; agencyId: string }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [activeListings, activeCustomers, allDealTypes] = await Promise.all([
      tx
        .select({
          listingId: listings.id,
          listingDealCode: dealTypes.code,
          propertyTypeId: properties.propertyTypeId,
          locationId: properties.locationId,
          priceTotalToman: listings.priceTotalToman,
          monthlyRentToman: listings.monthlyRentToman,
          areaSqm: properties.areaSqm,
        })
        .from(listings)
        .innerJoin(properties, eq(listings.propertyId, properties.id))
        .innerJoin(dealTypes, eq(listings.dealTypeId, dealTypes.id))
        .where(isNull(listings.archivedAt)),
      tx.select().from(agencyCustomers).where(isNull(agencyCustomers.archivedAt)),
      tx.select().from(dealTypes),
    ]);

    const dealCodeById = new Map(allDealTypes.map((d) => [d.id, d.code]));
    let createdCount = 0;

    for (const c of activeCustomers) {
      const criteria: CustomerCriteria = {
        customerId: c.id,
        desiredDealCode: c.desiredDealTypeId ? dealCodeById.get(c.desiredDealTypeId) ?? null : null,
        desiredPropertyTypeId: c.desiredPropertyTypeId,
        desiredLocationIds: c.desiredLocationIdsJson ?? [],
        minBudgetToman: c.minBudgetToman,
        maxBudgetToman: c.maxBudgetToman,
        minRentToman: c.minRentToman,
        maxRentToman: c.maxRentToman,
        minAreaSqm: c.minAreaSqm,
        maxAreaSqm: c.maxAreaSqm,
      };
      for (const l of activeListings) {
        const res = computeMatchScore(l, criteria);
        if (res.matched) {
          await tx
            .insert(matches)
            .values({
              agencyId: params.agencyId,
              listingId: l.listingId,
              customerId: c.id,
              score: res.score,
              breakdownJson: res.breakdown,
              status: "SUGGESTED",
            })
            .onConflictDoUpdate({
              target: [matches.agencyId, matches.listingId, matches.customerId],
              set: { score: res.score, breakdownJson: res.breakdown },
            });
          createdCount += 1;
        }
      }
    }

    const rows = await tx
      .select({
        id: matches.id,
        score: matches.score,
        status: matches.status,
        listingId: matches.listingId,
        customerId: matches.customerId,
        fileCode: listings.fileCode,
        propertyTitle: properties.title,
        customerName: agencyCustomers.fullName,
        customerPhone: agencyCustomers.phone,
        breakdownJson: matches.breakdownJson,
      })
      .from(matches)
      .innerJoin(listings, eq(matches.listingId, listings.id))
      .innerJoin(properties, eq(listings.propertyId, properties.id))
      .innerJoin(agencyCustomers, eq(matches.customerId, agencyCustomers.id))
      .orderBy(desc(matches.score));

    return { matchedPairsCount: createdCount, matches: rows };
  });
}
