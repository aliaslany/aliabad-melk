import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyMember, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCases } from "@/modules/cases/service";
import { listScopedActivities } from "@/modules/activities/service";
import { AgentCasesClient } from "@/components/agent/agent-cases-client";
import { StatCard } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgentPortalPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyMember(auth);
  const ctx = toDbContext(auth, { agencyId: membership.agencyId });
  const db = getDb();

  const [cases, activities] = await Promise.all([
    listAgencyCases(db, ctx),
    listScopedActivities(db, ctx),
  ]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="پرونده‌های ارجاع‌شده" value={toPersianDigits(cases.length)} tone="brand" />
        <StatCard
          label="پیگیری‌های عقب‌افتاده"
          value={toPersianDigits(activities.overdueFollowUps.length)}
          tone="warning"
        />
        <StatCard label="بازدیدهای برنامه‌ریزی‌شده" value={toPersianDigits(activities.visits.length)} />
        <StatCard label="تعاملات ثبت‌شده" value={toPersianDigits(activities.interactions.length)} />
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-bold text-ink">پرونده‌های ارجاع‌شده به شما</h2>
        <AgentCasesClient cases={cases} currentMemberId={membership.memberId} />
      </div>
    </div>
  );
}
