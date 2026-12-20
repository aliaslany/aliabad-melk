import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card } from "@/components/ui/card";
import { getCurrentSession } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const NAV_ITEMS = [
  { href: "/agency", label: "داشبورد مدیریتی" },
  { href: "/agency#listings", label: "بانک فایل‌ها" },
  { href: "/agency#customers", label: "بانک مشتریان" },
  { href: "/agency#inbox", label: "درخواست‌های ورودی" },
  { href: "/agency#matching", label: "تطبیق فایل و مشتری" },
  { href: "/agency#agents", label: "مدیریت مشاوران" },
  { href: "/agency#assignments", label: "ارجاع پرونده‌ها" },
  { href: "/agency#activities", label: "پیگیری و بازدیدها" },
  { href: "/agency#deals", label: "معاملات و کمیسیون" },
  { href: "/agency#sms", label: "پنل پیامکی" },
  { href: "/agency#reports", label: "گزارش عملکرد" },
  { href: "/agency#settings", label: "تنظیمات و لینک اختصاصی" },
];

export default async function AgencyLayout({ children }: { children: ReactNode }) {
  const auth = await getCurrentSession();
  if (!auth) {
    redirect("/login?next=/agency");
  }
  const hasManagerRole = auth.memberships.some((m) => m.role === "AGENCY_MANAGER");
  if (!hasManagerRole) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <Card className="max-w-md text-center">
          <h1 className="text-lg font-bold text-danger">عدم دسترسی</h1>
          <p className="mt-2 text-sm text-ink-muted">
            این پنل صرفاً برای مدیران دفاتر املاک مجاز در دسترس است.
          </p>
          <Link
            href="/agencies/register"
            className="mt-4 inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            درخواست عضویت دفتر املاک
          </Link>
        </Card>
      </div>
    );
  }
  return (
    <PortalShell
      portalTitle="پنل مدیریت دفتر املاک (CRM مستقل)"
      roleLabel="مدیر دفتر"
      navItems={NAV_ITEMS}
    >
      {children}
    </PortalShell>
  );
}
