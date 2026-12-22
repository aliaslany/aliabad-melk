import { getDb } from "@/db";
import { listLocationRequestsForAdmin } from "@/modules/catalog/location-requests";
import { getCatalogSnapshot, listFormSchemaMatrix } from "@/modules/catalog/service";
import { AdminCatalogsClient } from "@/components/admin/admin-catalogs-client";

export const dynamic = "force-dynamic";

export default async function AdminCatalogsPage() {
  const db = getDb();
  const [snapshot, locationRequests, formMatrix] = await Promise.all([
    getCatalogSnapshot(db),
    listLocationRequestsForAdmin(db),
    listFormSchemaMatrix(db),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">مناطق جغرافیایی، درخواست‌های مکان و قواعد فرم پویا</h2>
        <p className="mt-1 text-sm text-ink-muted">
          مدیریت داده‌های پایه، تأیید مکان‌های پیشنهادی مشتریان، نام‌های محلی/جایگزین و فیلدهای اجباری فرم پویا.
        </p>
      </div>
      <AdminCatalogsClient
        initialLocations={snapshot.locations}
        initialDealTypes={snapshot.dealTypes}
        initialPropertyTypes={snapshot.propertyTypes}
        initialLocationRequests={locationRequests}
        initialFormFields={formMatrix.fields}
        initialFormRules={formMatrix.rules}
      />
    </div>
  );
}
