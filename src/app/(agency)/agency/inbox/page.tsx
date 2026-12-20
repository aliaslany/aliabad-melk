import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCases } from "@/modules/cases/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/timers";

export const dynamic = "force-dynamic";

export default async function AgencyInboxPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const cases = await listAgencyCases(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">درخواست‌های ورودی و پرونده‌های دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          صرف مشاهده درخواست پاسخ رسمی محسوب نمی‌شود؛ فقط تأیید یا رد رسمی مهلت ۲۴ ساعته را متوقف می‌کند.
        </p>
      </div>
      <div className="space-y-3">
        {cases.map((c) => (
          <Card key={c.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">{c.title}</p>
                <p className="font-mono text-xs text-ink-muted">{c.trackingCode}</p>
              </div>
              <Badge variant={c.status === "PENDING_OFFICE_RESPONSE" ? "warning" : "brand"}>
                {c.status}
              </Badge>
            </div>
            <p className="text-xs text-ink-muted">
              مهلت پاسخ ۲۴ ساعته:{" "}
              {formatJalaliDateTime(new Date(c.responseDeadlineAt), { includeTime: true })}
            </p>
          </Card>
        ))}
        {cases.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">در حال حاضر درخواست ورودی جدیدی وجود ندارد.</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
