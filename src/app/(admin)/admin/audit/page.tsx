import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/timers";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const rows = await getDb()
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(50);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">گزارش‌های امنیتی و تاریخچه اقدامات (Audit Log)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          این جدول برای نقش اجرایی فقط قابل افزودن (Append-Only) است و امکان ویرایش یا حذف ندارد.
        </p>
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-right text-sm">
          <thead className="border-b border-border bg-canvas text-xs text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-medium">عملیات</th>
              <th className="px-4 py-3 font-medium">موجودیت</th>
              <th className="px-4 py-3 font-medium">شناسه</th>
              <th className="px-4 py-3 font-medium">زمان (تهران)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                  {r.action}
                </td>
                <td className="px-4 py-3 text-xs text-ink-muted">{r.entityType}</td>
                <td className="px-4 py-3 font-mono text-xs text-ink-muted">
                  {r.entityId ?? "—"}
                </td>
                <td className="px-4 py-3 text-xs text-ink-muted tabular-nums">
                  {formatJalaliDateTime(r.createdAt, { includeTime: true })}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-ink-muted">
                  هنوز رویدادی ثبت نشده است.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
