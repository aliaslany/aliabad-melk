import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { systemSettings } from "@/db/schema";
import { listAgencyMembers } from "@/modules/assignments/service";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCases } from "@/modules/cases/service";
import { AgencyInboxClient } from "@/components/agency/agency-inbox-client";

export const dynamic = "force-dynamic";

export default async function AgencyInboxPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const db = getDb();

  const [cases, members, [rejSetting]] = await Promise.all([
    listAgencyCases(db, toDbContext(auth, { agencyId: membership.agencyId })),
    listAgencyMembers(db, membership.agencyId),
    db
      .select({ valueJson: systemSettings.valueJson })
      .from(systemSettings)
      .where(eq(systemSettings.key, "rejection_reason_mode"))
      .limit(1),
  ]);

  const rejectionReasonMode =
    rejSetting?.valueJson === "required" || rejSetting?.valueJson === "disabled"
      ? rejSetting.valueJson
      : "optional";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">درخواست‌های ورودی و پرونده‌های دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          صرف مشاهده درخواست پاسخ رسمی محسوب نمی‌شود؛ فقط تأیید یا رد رسمی مهلت ۲۴ ساعته را متوقف می‌کند.
        </p>
      </div>
      <AgencyInboxClient
        initialCases={cases}
        members={members}
        rejectionReasonMode={rejectionReasonMode}
      />
    </div>
  );
}
