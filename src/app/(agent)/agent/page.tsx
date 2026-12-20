import { PortalShell } from "@/components/layout/portal-shell";
import { Card, StatCard } from "@/components/ui/card";

const NAV_ITEMS = [
  { href: "/agent", label: "پرونده‌های ارجاع‌شده" },
  { href: "/agent#calls", label: "تماس‌های امروز" },
  { href: "/agent#overdue", label: "پیگیری‌های عقب‌افتاده" },
  { href: "/agent#visits", label: "بازدیدها" },
  { href: "/agent#negotiations", label: "مذاکرات فعال" },
  { href: "/agent#history", label: "تاریخچه فعالیت شخصی" },
];

export default function AgentPortalPage() {
  return (
    <PortalShell
      portalTitle="پنل مشاور املاک"
      roleLabel="مشاور"
      badgeVariant="neutral"
      navItems={NAV_ITEMS}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="پرونده‌های ارجاع‌شده" value="۰" tone="brand" />
        <StatCard label="تماس‌های امروز" value="۰" />
        <StatCard label="پیگیری‌های عقب‌افتاده" value="۰" tone="warning" />
        <StatCard label="بازدیدهای برنامه‌ریزی‌شده" value="۰" />
      </div>

      <Card className="mt-6">
        <h2 className="text-base font-bold text-ink">محدودیت قطعی سطح دسترسی مشاور</h2>
        <p className="mt-2 text-sm leading-7 text-ink-muted">
          شما صرفاً پرونده‌هایی را مشاهده و پیگیری می‌کنید که مدیر دفتر به‌صورت مستقیم به شما ارجاع داده است.
          امکان مشاهده کل بانک فایل و مشتریان دفتر، پرونده‌های سایر مشاوران، تخصیص شخصی یا انتقال مسئولیت
          در سرور و پایگاه داده مسدود شده است.
        </p>
      </Card>
    </PortalShell>
  );
}
