import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { recomputeAgencyMatches } from "@/modules/matching/service";
import { AgencyMatchingClient } from "@/components/agency/agency-matching-client";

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
      <h2 className="text-xl font-bold text-ink">تطبیق هوشمند فایل و مشتری (داخل دفتر)</h2>
      <AgencyMatchingClient initialMatches={result.matches} />
    </div>
  );
}
