import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { getCatalogSnapshot } from "@/modules/catalog/service";
import { listAgencyCustomers } from "@/modules/customers/service";
import { AgencyCustomersClient } from "@/components/agency/agency-customers-client";

export const dynamic = "force-dynamic";

export default async function AgencyCustomersPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const ctx = toDbContext(auth, { agencyId: membership.agencyId });
  const db = getDb();

  const [customers, catalog] = await Promise.all([
    listAgencyCustomers(db, ctx),
    getCatalogSnapshot(db),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">بانک مشتریان اختصاصی دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          شماره تماس و مشخصات مشتریان هر دفتر کاملاً محرمانه است و برای سایر دفاتر قابل مشاهده نیست.
        </p>
      </div>
      <AgencyCustomersClient
        initialCustomers={customers}
        locations={catalog.locations.filter((l) => l.isActive)}
        dealTypes={catalog.dealTypes.filter((d) => d.isActive)}
        propertyTypes={catalog.propertyTypes.filter((p) => p.isActive)}
      />
    </div>
  );
}
