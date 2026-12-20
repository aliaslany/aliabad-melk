import Link from "next/link";
import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { getAgencyDashboardStats } from "@/modules/reports/service";
import { Card, StatCard } from "@/components/ui/card";
import { formatToman, toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgencyPortalPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const stats = await getAgencyDashboardStats(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="فایل‌های فعال" value={toPersianDigits(stats.activeListings)} tone="brand" />
        <StatCard label="مشتریان دفتر" value={toPersianDigits(stats.totalCustomers)} />
        <StatCard
          label="در انتظار پاسخ رسمی (۲۴ ساعت)"
          value={toPersianDigits(stats.pendingInbox)}
          tone="warning"
        />
        <StatCard label="پیگیری‌های عقب‌افتاده" value={toPersianDigits(stats.overdueFollowUps)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="بازدیدهای برنامه‌ریزی‌شده" value={toPersianDigits(stats.scheduledVisits)} />
        <StatCard
          label="معاملات ثبت‌شده"
          value={toPersianDigits(stats.dealsCount)}
          hint={stats.dealsVolumeToman > 0 ? formatToman(stats.dealsVolumeToman, { compact: true }) : undefined}
        />
        <StatCard
          label="مجموع کمیسیون"
          value={stats.commissionTotalToman > 0 ? formatToman(stats.commissionTotalToman, { compact: true }) : "۰"}
        />
        <StatCard
          label="پیامک‌های ارسالی دفتر"
          value={toPersianDigits(stats.smsSentCount)}
          hint={`${toPersianDigits(stats.smsSegmentsTotal)} بخش`}
        />
      </div>

      <Card>
        <h2 className="text-base font-bold text-ink">لینک اختصاصی دفتر: {membership.agencyNameFa}</h2>
        <p className="mt-2 font-mono text-sm text-brand" dir="ltr">
          /agency/{membership.agencySlug}
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <Link href="/agency/listings" className="rounded-lg bg-brand px-3 py-2 font-semibold text-white">
            مدیریت فایل‌ها
          </Link>
          <Link href="/agency/customers" className="rounded-lg border border-border px-3 py-2 text-ink">
            مدیریت مشتریان
          </Link>
          <Link href="/agency/inbox" className="rounded-lg border border-border px-3 py-2 text-ink">
            صندوق درخواست‌های ورودی
          </Link>
        </div>
      </Card>
    </div>
  );
}
