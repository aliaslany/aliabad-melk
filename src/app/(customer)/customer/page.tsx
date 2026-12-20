import { PortalShell } from "@/components/layout/portal-shell";
import { Card, StatCard } from "@/components/ui/card";

const NAV_ITEMS = [
  { href: "/customer", label: "پرونده‌های من" },
  { href: "/submit/file", label: "ثبت فایل جدید" },
  { href: "/submit/request", label: "ثبت درخواست جدید" },
  { href: "/agencies", label: "انتخاب / مشاهده دفاتر" },
];

export default function CustomerPortalPage() {
  return (
    <PortalShell
      portalTitle="پنل مشتریان"
      roleLabel="مشتری"
      navItems={NAV_ITEMS}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="پرونده‌های فعال" value="۰" tone="brand" />
        <StatCard label="در انتظار پاسخ دفتر" value="۰" tone="warning" />
        <StatCard label="در حال رسیدگی" value="۰" />
        <StatCard label="خاتمه‌یافته / منتقل‌شده" value="۰" />
      </div>

      <Card className="mt-6">
        <h2 className="text-base font-bold text-ink">اصول دسترسی پنل مشتری</h2>
        <ul className="mt-3 list-disc space-y-2 pr-5 text-sm leading-7 text-ink-muted">
          <li>تنها پرونده‌ها و اطلاعات متعلق به خودتان نمایش داده می‌شود.</li>
          <li>پس از پایان مهلت ۲۴ ساعته بدون پاسخ یا پایان مدت رسیدگی، تصمیم تمدید، خاتمه یا انتقال کاملاً با شماست.</li>
          <li>در انتقال پرونده (بسته به تنظیم فعال‌شده در مدیریت مرکزی)، می‌توانید با چک‌باکس انتخاب کنید کدام مدارک و بخش‌ها به دفتر جدید منتقل شوند.</li>
        </ul>
      </Card>
    </PortalShell>
  );
}
