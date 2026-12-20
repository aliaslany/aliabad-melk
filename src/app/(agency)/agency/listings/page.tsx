import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { getCatalogSnapshot } from "@/modules/catalog/service";
import { listAgencyListings } from "@/modules/listings/service";
import { listAgencyProperties } from "@/modules/properties/service";
import { AgencyListingsClient } from "@/components/agency/agency-listings-client";

export const dynamic = "force-dynamic";

export default async function AgencyListingsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const ctx = toDbContext(auth, { agencyId: membership.agencyId });
  const db = getDb();

  const [listings, properties, catalog] = await Promise.all([
    listAgencyListings(db, ctx),
    listAgencyProperties(db, ctx),
    getCatalogSnapshot(db),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">بانک فایل‌های اختصاصی دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          مفهوم «ملک» از «فایل معاملاتی» جدا است؛ می‌توانید برای یک ملک موجود چند فایل مجزا (مثلاً فروش و اجاره) ثبت کنید.
        </p>
      </div>
      <AgencyListingsClient
        initialListings={listings}
        existingProperties={properties.map((p) => ({ id: p.id, title: p.title }))}
        locations={catalog.locations.filter((l) => l.isActive)}
        dealTypes={catalog.dealTypes.filter((d) => d.isActive)}
        propertyTypes={catalog.propertyTypes.filter((p) => p.isActive)}
      />
    </div>
  );
}
