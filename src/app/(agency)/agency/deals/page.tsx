import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyFinance } from "@/modules/finance/service";
import { Card } from "@/components/ui/card";
import { formatToman } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgencyDealsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const data = await listAgencyFinance(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">معاملات، کمیسیون‌ها و هزینه‌ها</h2>
        <p className="mt-1 text-sm text-ink-muted">
          درآمد اشتراک سامانه کاملاً از کمیسیون و حق‌الزحمه معرفی جدا نگه داشته می‌شود.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs text-ink-muted">تعداد معاملات</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{data.transactions.length}</p>
        </Card>
        <Card>
          <p className="text-xs text-ink-muted">رکوردهای کمیسیون</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{data.commissions.length}</p>
        </Card>
        <Card>
          <p className="text-xs text-ink-muted">هزینه‌های ثبت‌شده</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{data.expenses.length}</p>
        </Card>
      </div>
      {data.transactions.map((t) => (
        <Card key={t.id} className="flex items-center justify-between">
          <p className="text-sm text-ink">{t.notes ?? "معامله ثبت‌شده"}</p>
          <p className="font-bold text-brand tabular-nums">
            {formatToman(t.dealAmountToman, { compact: true })}
          </p>
        </Card>
      ))}
    </div>
  );
}
