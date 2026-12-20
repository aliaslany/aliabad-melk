import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyMember, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCases } from "@/modules/cases/service";
import { listScopedActivities } from "@/modules/activities/service";
import { Badge } from "@/components/ui/badge";
import { Card, StatCard } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";
import { formatJalaliDateTime } from "@/lib/timers";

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
        <StatCard
          label="پرونده‌های ارجاع‌شده"
          value={toPersianDigits(cases.length)}
          tone="brand"
        />
        <StatCard
          label="پیگیری‌های عقب‌افتاده"
          value={toPersianDigits(activities.overdueFollowUps.length)}
          tone="warning"
        />
        <StatCard
          label="بازدیدهای برنامه‌ریزی‌شده"
          value={toPersianDigits(activities.visits.length)}
        />
        <StatCard
          label="تعاملات ثبت‌شده"
          value={toPersianDigits(activities.interactions.length)}
        />
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-bold text-ink">پرونده‌های ارجاع‌شده به شما</h2>
        {cases.map((c) => (
          <Card key={c.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">{c.title}</p>
                <p className="font-mono text-xs text-ink-muted">{c.trackingCode}</p>
              </div>
              <Badge variant="brand">{c.status}</Badge>
            </div>
            {c.handlingExpiresAt ? (
              <p className="text-xs text-ink-muted">
                پایان مدت رسیدگی:{" "}
                {formatJalaliDateTime(new Date(c.handlingExpiresAt), { includeTime: true })}
              </p>
            ) : null}
          </Card>
        ))}
        {cases.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">
              هنوز پرونده‌ای توسط مدیر دفتر به شما ارجاع داده نشده است.
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
