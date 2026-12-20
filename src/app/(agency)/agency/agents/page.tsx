import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { listAgencyMembers } from "@/modules/assignments/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AgencyAgentsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const members = await listAgencyMembers(getDb(), membership.agencyId);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">مدیریت مشاوران دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          مشاوران صرفاً به پرونده‌هایی دسترسی دارند که مدیر دفتر به آن‌ها ارجاع دهد. با غیرفعال‌سازی، سوابق حفظ و نشست فعال مشاور بلافاصله لغو می‌شود.
        </p>
      </div>
      <div className="space-y-3">
        {members.map((m) => (
          <Card key={m.memberId} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{m.fullName ?? "کاربر"}</p>
              <p className="font-mono text-xs text-ink-muted" dir="ltr">{m.phone}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={m.role === "AGENCY_MANAGER" ? "brand" : "neutral"}>
                {m.role === "AGENCY_MANAGER" ? "مدیر دفتر" : "مشاور"}
              </Badge>
              <Badge variant={m.isActive ? "brand" : "danger"}>
                {m.isActive ? "فعال" : "غیرفعال"}
              </Badge>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
