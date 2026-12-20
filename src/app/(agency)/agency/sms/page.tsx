import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencySmsHistory } from "@/modules/sms/bulk";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgencySmsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const history = await listAgencySmsHistory(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">پنل پیامکی اختصاصی دفتر (ملی‌پیامک)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          ارسال تکی و گروهی فایل‌های اختصاصی به مشتریان همین دفتر با رعایت رضایت، جلوگیری از ارسال تکراری و دفتر کل داخلی مصرف.
        </p>
      </div>
      <div className="space-y-3">
        {history.batches.map((b) => (
          <Card key={b.id} className="space-y-1">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-ink">{b.messageText.slice(0, 80)}</p>
              <Badge variant="brand">{b.status}</Badge>
            </div>
            <p className="text-xs text-ink-muted">
              گیرندگان: {toPersianDigits(b.recipientCount)} · بخش‌های تخمینی:{" "}
              {toPersianDigits(b.estimatedSegments)}
            </p>
          </Card>
        ))}
        {history.batches.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">
              هنوز ارسال گروهی ثبت نشده است (ارسال از طریق{" "}
              <span className="font-mono text-xs">POST /api/v1/agency/sms</span>).
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
