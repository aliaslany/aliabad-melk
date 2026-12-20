import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card } from "@/components/ui/card";
import { getCurrentSession } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const NAV_ITEMS = [
  { href: "/agent", label: "پرونده‌های ارجاع‌شده" },
  { href: "/agent#calls", label: "تماس‌های امروز" },
  { href: "/agent#overdue", label: "پیگیری‌های عقب‌افتاده" },
  { href: "/agent#visits", label: "بازدیدها" },
  { href: "/agent#negotiations", label: "مذاکرات فعال" },
  { href: "/agent#history", label: "تاریخچه فعالیت شخصی" },
];

export default async function AgentLayout({ children }: { children: ReactNode }) {
  const auth = await getCurrentSession();
  if (!auth) {
    redirect("/login?next=/agent");
  }
  const hasAgencyMembership = auth.memberships.length > 0;
  if (!hasAgencyMembership) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <Card className="max-w-md text-center">
          <h1 className="text-lg font-bold text-danger">عدم دسترسی</h1>
          <p className="mt-2 text-sm text-ink-muted">
            شما عضو فعال هیچ دفتر املاکی نیستید.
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
      portalTitle="پنل مشاور املاک"
      roleLabel="مشاور"
      badgeVariant="neutral"
      navItems={NAV_ITEMS}
    >
      {children}
    </PortalShell>
  );
}
