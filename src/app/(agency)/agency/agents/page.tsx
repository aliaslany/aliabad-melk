import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { listAgencyMembers } from "@/modules/assignments/service";
import { AgencyAgentsClient } from "@/components/agency/agency-agents-client";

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
      <AgencyAgentsClient initialMembers={members} />
    </div>
  );
}
