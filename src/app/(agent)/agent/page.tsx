import { Card, StatCard } from "@/components/ui/card";

export default function AgentPortalPage() {
  return (
    <>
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
    </>
  );
}
