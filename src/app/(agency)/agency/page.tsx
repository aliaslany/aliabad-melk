import { Card, StatCard } from "@/components/ui/card";

export default function AgencyPortalPage() {
  return (
    <>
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
    </>
  );
}
