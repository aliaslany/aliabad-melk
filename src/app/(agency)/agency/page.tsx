import { PortalShell } from "@/components/layout/portal-shell";
import { Card, StatCard } from "@/components/ui/card";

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

export default function AgencyPortalPage() {
  return (
    <PortalShell
      portalTitle="پنل مدیریت دفتر املاک (CRM مستقل)"
      roleLabel="مدیر دفتر"
      navItems={NAV_ITEMS}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="فایل‌های فعال" value="۰" tone="brand" />
        <StatCard label="مشتریان دفتر" value="۰" />
        <StatCard label="در انتظار پاسخ رسمی (۲۴ ساعت)" value="۰" tone="warning" />
        <StatCard label="پیگیری‌های امروز" value="۰" />
      </div>

      <Card className="mt-6">
        <h2 className="text-base font-bold text-ink">جداسازی کامل اطلاعات دفتر</h2>
        <p className="mt-2 text-sm leading-7 text-ink-muted">
          بانک فایل و بانک مشتری این دفتر در سطح پایگاه داده (PostgreSQL RLS) با شناسه اختصاصی
          دفتر محافظت می‌شوند و هیچ دفتر دیگری به آن‌ها دسترسی ندارد. استفاده از CRM کاملاً مستقل
          از دریافت درخواست‌های عمومی است.
        </p>
      </Card>
    </PortalShell>
  );
}
