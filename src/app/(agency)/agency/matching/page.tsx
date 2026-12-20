import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { recomputeAgencyMatches } from "@/modules/matching/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgencyMatchingPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const result = await recomputeAgencyMatches(getDb(), {
    ctx: toDbContext(auth, { agencyId: membership.agencyId }),
    agencyId: membership.agencyId,
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">تطبیق هوشمند فایل و مشتری (صرفاً داخل دفتر)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          الگوریتم با تلورانس ۱۵٪ روی قیمت و متراژ صرفاً روی بانک فایل و مشتریان همین دفتر اجرا می‌شود.
        </p>
      </div>
      <div className="space-y-3">
        {result.matches.map((m) => (
          <Card key={m.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{m.propertyTitle}</p>
              <p className="text-xs text-ink-muted">
                فایل <span className="font-mono">{m.fileCode}</span> ↔ مشتری: {m.customerName}
              </p>
            </div>
            <Badge variant="brand">تطابق {toPersianDigits(m.score)}٪</Badge>
          </Card>
        ))}
        {result.matches.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">هنوز تطابقی میان فایل‌ها و مشتریان ثبت‌شده وجود ندارد.</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
