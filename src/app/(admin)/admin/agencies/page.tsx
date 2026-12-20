import { getDb } from "@/db";
import { listAgenciesForAdmin } from "@/modules/agencies/service";
import { AdminAgenciesPanel } from "@/components/admin/admin-agencies-panel";

export const dynamic = "force-dynamic";

export default async function AdminAgenciesPage() {
  const agencies = await listAgenciesForAdmin(getDb());
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">تأیید و مدیریت دفاتر املاک</h2>
        <p className="mt-1 text-sm text-ink-muted">
          تنها دفاتر با وضعیت «تأییدشده» و تیک انتشار عمومی در دایرکتوری سایت نمایش داده می‌شوند.
        </p>
      </div>
      <AdminAgenciesPanel initialAgencies={agencies} />
    </div>
  );
}
