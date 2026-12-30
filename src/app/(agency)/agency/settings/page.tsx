import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { agencies, agencySettings } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { AgencySettingsClient } from "@/components/agency/agency-settings-client";

export const dynamic = "force-dynamic";

export default async function AgencySettingsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const db = getDb();
  const [[settings], [agency]] = await Promise.all([
    db
      .select()
      .from(agencySettings)
      .where(eq(agencySettings.agencyId, membership.agencyId))
      .limit(1),
    db
      .select({
        isPublishedPublicly: agencies.isPublishedPublicly,
        publicPhone: agencies.publicPhone,
        publicAddress: agencies.publicAddress,
        publicBio: agencies.publicBio,
        publicLogoUrl: agencies.publicLogoUrl,
        publicBannerUrl: agencies.publicBannerUrl,
        workingHoursFa: agencies.workingHoursFa,
        latitude: agencies.latitude,
        longitude: agencies.longitude,
        showConsultantsPublicly: agencies.showConsultantsPublicly,
      })
      .from(agencies)
      .where(eq(agencies.id, membership.agencyId))
      .limit(1),
  ]);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-ink">تنظیمات، صفحه مجازی، QR و خروجی اطلاعات</h2>
      <AgencySettingsClient
        agencySlug={membership.agencySlug}
        agencyNameFa={membership.agencyNameFa}
        siteUrl={getEnv().SITE_URL}
        initialSettings={settings ?? null}
        initialProfile={agency ?? null}
      />
    </div>
  );
}
