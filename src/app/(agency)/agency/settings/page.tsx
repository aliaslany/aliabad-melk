import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AgencySettingsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-ink">تنظیمات و لینک اختصاصی دفتر</h2>
      <Card>
        <p className="text-sm font-medium text-ink">لینک اختصاصی جذب مشتری</p>
        <p className="mt-2 rounded-xl bg-canvas px-4 py-3 font-mono text-sm text-brand" dir="ltr">
          /agency/{membership.agencySlug}
        </p>
        <p className="mt-2 text-xs text-ink-muted">
          مشتریانی که از این لینک وارد می‌شوند، «{membership.agencyNameFa}» را به‌صورت پیش‌فرض در
          انتهای فرم ثبت فایل یا درخواست مشاهده می‌کنند.
        </p>
      </Card>
    </div>
  );
}
