import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card } from "@/components/ui/card";
import { getCurrentSession } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const ADMIN_NAV = [
  { href: "/admin", label: "داشبورد کلان" },
  { href: "/admin/agencies", label: "تأیید و مدیریت دفاتر" },
  { href: "/admin/reports", label: "گزارش‌های کلان" },
  { href: "/admin/sms", label: "قالب‌های پیامک و اعتبار" },
  { href: "/admin/catalogs", label: "مناطق و دسته‌بندی‌ها" },
  { href: "/admin/settings", label: "تنظیمات و کلیدهای سامانه" },
  { href: "/admin/audit", label: "گزارش‌های امنیتی (Audit)" },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const auth = await getCurrentSession();
  if (!auth) {
    redirect("/login?next=/admin");
  }

  if (!auth.isCentralAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <Card className="max-w-md text-center">
          <h1 className="text-lg font-bold text-danger">عدم دسترسی</h1>
          <p className="mt-2 text-sm text-ink-muted">
            این بخش صرفاً در اختیار مدیریت مرکزی علی‌آباد ملک است.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            بازگشت به صفحه اصلی
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <PortalShell
      portalTitle="پنل مدیریت مرکزی علی‌آباد ملک"
      roleLabel="مدیریت مرکزی"
      badgeVariant="warning"
      navItems={ADMIN_NAV}
    >
      {children}
    </PortalShell>
  );
}
