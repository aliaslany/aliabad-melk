import { getDb } from "@/db";
import { getCatalogSnapshot } from "@/modules/catalog/service";
import { AdminCatalogsClient } from "@/components/admin/admin-catalogs-client";

export const dynamic = "force-dynamic";

export default async function AdminCatalogsPage() {
  const snapshot = await getCatalogSnapshot(getDb());

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">مناطق جغرافیایی، انواع معامله و انواع ملک</h2>
        <p className="mt-1 text-sm text-ink-muted">
          مدیریت داده‌های پایه سامانه (افزودن منطقه جدید، افزودن نوع ملک یا فعال/غیرفعال‌سازی).
        </p>
      </div>
      <AdminCatalogsClient
        initialLocations={snapshot.locations}
        initialDealTypes={snapshot.dealTypes}
        initialPropertyTypes={snapshot.propertyTypes}
      />
    </div>
  );
}
