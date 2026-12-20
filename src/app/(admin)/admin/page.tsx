import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Card, StatCard } from "@/components/ui/card";

const NAV_ITEMS = [
  { href: "/admin", label: "داشبورد کلان" },
  { href: "/admin#agencies", label: "تأیید و مدیریت دفاتر" },
  { href: "/admin#central-cases", label: "پرونده‌های علی‌آباد ملک" },
  { href: "/admin#sms", label: "قالب‌های پیامک و اعتبار" },
  { href: "/admin#catalogs", label: "مناطق و دسته‌بندی‌ها" },
  { href: "/admin#settings", label: "تنظیمات و کلیدهای سامانه" },
  { href: "/admin#subscriptions", label: "اشتراک‌ها و تعرفه‌ها" },
  { href: "/admin#audit", label: "گزارش‌های امنیتی (Audit)" },
];

export default function AdminPortalPage() {
  return (
    <PortalShell
      portalTitle="پنل مدیریت مرکزی علی‌آباد ملک"
      roleLabel="مدیریت مرکزی"
      badgeVariant="warning"
      navItems={NAV_ITEMS}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="دفاتر تأییدشده" value="۱" hint="علی‌آباد ملک (پیش‌فرض)" tone="brand" />
        <StatCard label="در انتظار تأیید" value="۰" />
        <StatCard label="نرخ پاسخ‌گویی ۲۴ ساعته" value="—" />
        <StatCard label="پرونده‌های مستقیم مرکزی" value="۰" />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">تنظیمات کلیدی سامانه</h2>
            <Badge variant="neutral">system_settings</Badge>
          </div>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2">
              <span>چک‌باکس انتخاب مدارک هنگام انتقال پرونده</span>
              <Badge variant="brand">فعال (قابل تغییر)</Badge>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2">
              <span>حق‌الزحمه معرفی مؤثر (۰.۳٪ یا ۳٪)</span>
              <Badge variant="warning">غیرفعال تا تعیین تکلیف</Badge>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2">
              <span>مهلت رسمی پاسخ‌گویی دفتر</span>
              <Badge variant="neutral">۲۴ ساعت تقویمی (۲۴/۷)</Badge>
            </li>
          </ul>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-ink">حدود دسترسی مدیریت مرکزی</h2>
          <p className="mt-2 text-sm leading-7 text-ink-muted">
            مدیریت مرکزی صرفاً پرونده‌هایی را به‌صورت روزمره پیگیری می‌کند که مشتری گزینه
            «علی‌آباد ملک» را انتخاب کرده است. هرگونه مشاهده کنترل‌شده روی داده‌های حساس سایر
            دفاتر نیازمند ثبت دلیل و ذخیره دائمی در <span className="font-mono text-xs">access_logs</span> و{" "}
            <span className="font-mono text-xs">audit_logs</span> است.
          </p>
        </Card>
      </div>
    </PortalShell>
  );
}
