import { getDb } from "@/db";
import { listSystemSettings } from "@/modules/settings/service";
import { AdminSettingsPanel } from "@/components/admin/admin-settings-panel";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const settings = await listSystemSettings(getDb());
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">تنظیمات و کلیدهای سامانه</h2>
        <p className="mt-1 text-sm text-ink-muted">
          هر تغییر فوراً ذخیره شده و به همراه مقدار قبلی و جدید در <span className="font-mono text-xs">audit_logs</span> ثبت می‌شود.
        </p>
      </div>
      <AdminSettingsPanel initialSettings={settings} />
    </div>
  );
}
