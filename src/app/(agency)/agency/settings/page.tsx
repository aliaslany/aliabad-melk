import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { agencySettings } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { AgencySettingsClient } from "@/components/agency/agency-settings-client";

export const dynamic = "force-dynamic";

export default async function AgencySettingsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const [settings] = await getDb()
    .select()
    .from(agencySettings)
    .where(eq(agencySettings.agencyId, membership.agencyId))
    .limit(1);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-ink">تنظیمات و لینک اختصاصی دفتر</h2>
      <AgencySettingsClient
        agencySlug={membership.agencySlug}
        agencyNameFa={membership.agencyNameFa}
        siteUrl={getEnv().SITE_URL}
        initialSettings={settings ?? null}
      />
    </div>
  );
}
