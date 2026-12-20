import { getDb } from "@/db";
import { getCentralAdminStats } from "@/modules/reports/service";
import { StatCard } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const stats = await getCentralAdminStats(getDb());
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-ink">گزارش‌های کلان سامانه</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="دفاتر تأییدشده" value={toPersianDigits(stats.approvedAgencies)} tone="brand" />
        <StatCard label="کل کاربران" value={toPersianDigits(stats.totalUsers)} />
        <StatCard label="کل درخواست‌های عمومی" value={toPersianDigits(stats.totalRequests)} />
        <StatCard
          label="نرخ پاسخ‌گویی در مهلت ۲۴ ساعته"
          value={stats.responseRatePct !== null ? `${toPersianDigits(stats.responseRatePct)}٪` : "—"}
          tone="warning"
        />
        <StatCard label="کل پرونده‌ها" value={toPersianDigits(stats.totalCases)} />
        <StatCard label="معاملات انجام‌شده" value={toPersianDigits(stats.dealsClosed)} tone="brand" />
        <StatCard label="کل پیامک‌های ثبت‌شده" value={toPersianDigits(stats.smsSentCount)} />
        <StatCard label="کل بخش‌های پیامکی" value={toPersianDigits(stats.smsSegmentsTotal)} />
      </div>
    </div>
  );
}
