import { getDb } from "@/db";
import {
  listAgenciesForAdmin,
  listPendingPublicListingsForAdmin,
} from "@/modules/agencies/service";
import { AdminAgenciesPanel } from "@/components/admin/admin-agencies-panel";

export const dynamic = "force-dynamic";

export default async function AdminAgenciesPage() {
  const db = getDb();
  const [agencies, pendingPublicListings] = await Promise.all([
    listAgenciesForAdmin(db),
    listPendingPublicListingsForAdmin(db),
  ]);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">تأیید و مدیریت دفاتر، شناسه لینک و فایل‌های عمومی</h2>
        <p className="mt-1 text-sm text-ink-muted">
          تغییر شناسه (slug) هر دفتر به‌صورت دائمی لینک قدیمی را ریدایرکت می‌کند و اجازه بازاستفاده
          از شناسه‌های قبلی را نمی‌دهد. فایل‌های منتخب عمومی دفاتر تنها پس از تأیید اینجا منتشر
          می‌شوند.
        </p>
      </div>
      <AdminAgenciesPanel
        initialAgencies={agencies}
        initialPendingListings={pendingPublicListings}
      />
    </div>
  );
}
