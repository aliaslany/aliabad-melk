import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listScopedActivities } from "@/modules/activities/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/timers";

export const dynamic = "force-dynamic";

export default async function AgencyActivitiesPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const data = await listScopedActivities(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-ink">پیگیری‌ها، بازدیدها و تعاملات دفتر</h2>

      <Card className="space-y-3">
        <h3 className="text-base font-bold text-ink">
          پیگیری‌های عقب‌افتاده ({data.overdueFollowUps.length})
        </h3>
        {data.overdueFollowUps.map((f) => (
          <div key={f.id} className="flex items-center justify-between rounded-xl bg-warning-soft/40 px-3 py-2 text-xs">
            <span>{f.title}</span>
            <span className="tabular-nums">{formatJalaliDateTime(new Date(f.dueAt), { includeTime: true })}</span>
          </div>
        ))}
        {data.overdueFollowUps.length === 0 ? (
          <p className="text-xs text-ink-muted">پیگیری عقب‌افتاده‌ای وجود ندارد.</p>
        ) : null}
      </Card>

      <Card className="space-y-3">
        <h3 className="text-base font-bold text-ink">بازدیدها ({data.visits.length})</h3>
        {data.visits.map((v) => (
          <div key={v.id} className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2 text-xs">
            <span className="tabular-nums">{formatJalaliDateTime(new Date(v.scheduledAt), { includeTime: true })}</span>
            <Badge variant="neutral">{v.status}</Badge>
          </div>
        ))}
        {data.visits.length === 0 ? <p className="text-xs text-ink-muted">بازدیدی ثبت نشده است.</p> : null}
      </Card>

      <Card className="space-y-3">
        <h3 className="text-base font-bold text-ink">تعاملات اخیر ({data.interactions.length})</h3>
        {data.interactions.map((i) => (
          <div key={i.id} className="space-y-1 rounded-xl bg-canvas px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <Badge variant={i.type === "INTERNAL_NOTE" ? "warning" : "brand"}>{i.type}</Badge>
              <span className="text-ink-muted tabular-nums">
                {formatJalaliDateTime(new Date(i.createdAt), { includeTime: true })}
              </span>
            </div>
            <p className="text-ink">{i.summary}</p>
          </div>
        ))}
        {data.interactions.length === 0 ? <p className="text-xs text-ink-muted">تعاملی ثبت نشده است.</p> : null}
      </Card>
    </div>
  );
}
