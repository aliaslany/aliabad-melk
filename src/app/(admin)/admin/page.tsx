import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { agencies, auditLogs } from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Card, StatCard } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";
import { getSystemSettingBoolean } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const db = getDb();
  const [approvedRows, pendingRows, auditRows, selectiveTransfer] =
    await Promise.all([
      db.select({ n: count() }).from(agencies).where(eq(agencies.status, "APPROVED")),
      db
        .select({ n: count() })
        .from(agencies)
        .where(eq(agencies.status, "PENDING_VERIFICATION")),
      db.select({ n: count() }).from(auditLogs),
      getSystemSettingBoolean(db, "transfer_selective_fields_enabled", true),
    ]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="دفاتر تأییدشده"
          value={toPersianDigits(approvedRows[0]?.n ?? 0)}
          tone="brand"
        />
        <StatCard
          label="دفاتر در انتظار بررسی"
          value={toPersianDigits(pendingRows[0]?.n ?? 0)}
          tone="warning"
        />
        <StatCard
          label="رکوردهای ثبت‌شده در Audit Log"
          value={toPersianDigits(auditRows[0]?.n ?? 0)}
        />
        <StatCard
          label="چک‌باکس انتقال انتخابی"
          value={selectiveTransfer ? "فعال" : "غیرفعال"}
          tone={selectiveTransfer ? "brand" : "default"}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">دسترسی سریع مدیریت مرکزی</h2>
            <Badge variant="brand">فاز ۱ فعال</Badge>
          </div>
          <div className="mt-4 grid gap-2 text-sm">
            <Link href="/admin/agencies" className="rounded-xl bg-canvas px-4 py-2.5 hover:bg-brand-soft">
              بررسی و تأیید درخواست‌های عضویت دفاتر ←
            </Link>
            <Link href="/admin/settings" className="rounded-xl bg-canvas px-4 py-2.5 hover:bg-brand-soft">
              تغییر کلید چک‌باکس انتقال، دلیل رد و مهلت SLA ←
            </Link>
            <Link href="/admin/sms" className="rounded-xl bg-canvas px-4 py-2.5 hover:bg-brand-soft">
              ثبت شناسه‌های پترن (bodyId) ملی‌پیامک و بررسی موجودی ←
            </Link>
            <Link href="/admin/audit" className="rounded-xl bg-canvas px-4 py-2.5 hover:bg-brand-soft">
              مشاهده گزارش‌های امنیتی غیرقابل حذف ←
            </Link>
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-ink">حدود دسترسی مدیریت مرکزی</h2>
          <p className="mt-2 text-sm leading-7 text-ink-muted">
            مدیریت مرکزی صرفاً پرونده‌هایی را به‌صورت روزمره پیگیری می‌کند که مشتری گزینه
            «علی‌آباد ملک» را انتخاب کرده است. هرگونه مشاهده کنترل‌شده روی داده‌های حساس سایر
            دفاتر نیازمند ثبت دلیل و ذخیره دائمی در{" "}
            <span className="font-mono text-xs">access_logs</span> و{" "}
            <span className="font-mono text-xs">audit_logs</span> است.
          </p>
        </Card>
      </div>
    </div>
  );
}
