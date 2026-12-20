import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCustomers } from "@/modules/customers/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AgencyCustomersPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const customers = await listAgencyCustomers(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">بانک مشتریان اختصاصی دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          شماره تماس و مشخصات مشتریان هر دفتر کاملاً محرمانه است و برای سایر دفاتر قابل مشاهده نیست.
        </p>
      </div>
      <div className="space-y-3">
        {customers.map((c) => (
          <Card key={c.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{c.fullName}</p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted" dir="ltr">
                {c.phone}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="neutral">{c.source}</Badge>
              {c.smsOptOut ? <Badge variant="warning">لغو پیامک تبلیغاتی</Badge> : null}
            </div>
          </Card>
        ))}
        {customers.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">هنوز مشتری در بانک دفتر ثبت نشده است.</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
