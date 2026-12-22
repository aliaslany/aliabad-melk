import { and, count, eq, isNull, lte, sql } from "drizzle-orm";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencies,
  agencyCustomers,
  agencyExpenses,
  agencyRequestCases,
  commissionRecords,
  followUps,
  listings,
  publicRequests,
  smsMessages,
  transactions,
  users,
  visits,
} from "@/db/schema";

export async function getAgencyDashboardStats(db: AppDatabase, ctx: DbContext) {
  const now = new Date();
  return withDbContext(db, ctx, async (tx) => {
    const [
      activeListings,
      totalCustomers,
      pendingInbox,
      overdueFollowUps,
      scheduledVisits,
      txTotals,
      commTotals,
      expTotals,
      smsTotals,
    ] = await Promise.all([
      tx.select({ n: count() }).from(listings).where(isNull(listings.archivedAt)),
      tx.select({ n: count() }).from(agencyCustomers).where(isNull(agencyCustomers.archivedAt)),
      tx
        .select({ n: count() })
        .from(agencyRequestCases)
        .where(eq(agencyRequestCases.status, "PENDING_OFFICE_RESPONSE")),
      tx
        .select({ n: count() })
        .from(followUps)
        .where(and(isNull(followUps.completedAt), lte(followUps.dueAt, now))),
      tx
        .select({ n: count() })
        .from(visits)
        .where(eq(visits.status, "SCHEDULED")),
      tx
        .select({
          count: count(),
          volume: sql<number>`coalesce(sum(${transactions.dealAmountToman}), 0)::bigint`,
        })
        .from(transactions),
      tx
        .select({
          total: sql<number>`coalesce(sum(${commissionRecords.amountToman}), 0)::bigint`,
        })
        .from(commissionRecords),
      tx
        .select({
          total: sql<number>`coalesce(sum(${agencyExpenses.amountToman}), 0)::bigint`,
        })
        .from(agencyExpenses),
      tx
        .select({
          count: count(),
          segments: sql<number>`coalesce(sum(${smsMessages.segments}), 0)::int`,
        })
        .from(smsMessages),
    ]);

    return {
      activeListings: activeListings[0]?.n ?? 0,
      totalCustomers: totalCustomers[0]?.n ?? 0,
      pendingInbox: pendingInbox[0]?.n ?? 0,
      overdueFollowUps: overdueFollowUps[0]?.n ?? 0,
      scheduledVisits: scheduledVisits[0]?.n ?? 0,
      dealsCount: txTotals[0]?.count ?? 0,
      dealsVolumeToman: Number(txTotals[0]?.volume ?? 0),
      commissionTotalToman: Number(commTotals[0]?.total ?? 0),
      expensesTotalToman: Number(expTotals[0]?.total ?? 0),
      smsSentCount: smsTotals[0]?.count ?? 0,
      smsSegmentsTotal: smsTotals[0]?.segments ?? 0,
    };
  });
}

export async function getCentralAdminStats(db: AppDatabase) {
  return withDbContext(db, { isSystemJob: true }, async (tx) => {
    const [
      approvedAgencies,
      pendingAgencies,
      totalUsers,
      totalRequests,
      totalCases,
      respondedInTime,
      dealsClosed,
      smsTotals,
    ] = await Promise.all([
      tx.select({ n: count() }).from(agencies).where(eq(agencies.status, "APPROVED")),
      tx
        .select({ n: count() })
        .from(agencies)
        .where(eq(agencies.status, "PENDING_VERIFICATION")),
      tx.select({ n: count() }).from(users),
      tx
        .select({ n: count() })
        .from(publicRequests)
        .where(eq(publicRequests.isDraft, false)),
      tx
        .select({ n: count() })
        .from(agencyRequestCases)
        .where(sql`${agencyRequestCases.status} <> 'DRAFT'`),
      tx
        .select({ n: count() })
        .from(agencyRequestCases)
        .where(
          sql`${agencyRequestCases.officeResponseStatus} IN ('ACCEPTED', 'REJECTED', 'NEEDS_REVISION')`
        ),
      tx
        .select({ n: count() })
        .from(agencyRequestCases)
        .where(eq(agencyRequestCases.status, "DEAL_CLOSED")),
      tx
        .select({
          count: count(),
          segments: sql<number>`coalesce(sum(${smsMessages.segments}), 0)::int`,
        })
        .from(smsMessages),
    ]);

    const casesNum = totalCases[0]?.n ?? 0;
    const respondedNum = respondedInTime[0]?.n ?? 0;
    const responseRatePct = casesNum > 0 ? Math.round((respondedNum / casesNum) * 100) : null;

    return {
      approvedAgencies: approvedAgencies[0]?.n ?? 0,
      pendingAgencies: pendingAgencies[0]?.n ?? 0,
      totalUsers: totalUsers[0]?.n ?? 0,
      totalRequests: totalRequests[0]?.n ?? 0,
      totalCases: casesNum,
      responseRatePct,
      dealsClosed: dealsClosed[0]?.n ?? 0,
      smsSentCount: smsTotals[0]?.count ?? 0,
      smsSegmentsTotal: smsTotals[0]?.segments ?? 0,
    };
  });
}
