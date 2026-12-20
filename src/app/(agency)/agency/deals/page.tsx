import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyFinance } from "@/modules/finance/service";
import { AgencyDealsClient } from "@/components/agency/agency-deals-client";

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
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">معاملات، کمیسیون‌ها و هزینه‌ها</h2>
        <p className="mt-1 text-sm text-ink-muted">
          درآمد اشتراک سامانه کاملاً از کمیسیون و حق‌الزحمه معرفی جدا نگه داشته می‌شود.
        </p>
      </div>
      <AgencyDealsClient
        initialTransactions={data.transactions}
        initialCommissions={data.commissions}
        initialExpenses={data.expenses}
      />
    </div>
  );
}
