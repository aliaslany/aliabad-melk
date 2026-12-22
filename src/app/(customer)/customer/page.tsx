import { getDb } from "@/db";
import { listPublishedAgencies } from "@/modules/agencies/service";
import { getCurrentSession } from "@/modules/auth/session";
import { listCustomerCases } from "@/modules/cases/service";
import { CustomerCasesClient } from "@/components/customer/customer-cases-client";
import { CustomerProfileGuard } from "@/components/customer/customer-profile-guard";

export const dynamic = "force-dynamic";

export default async function CustomerPortalPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const db = getDb();
  const [data, agencies] = await Promise.all([
    listCustomerCases(db, auth.userId),
    listPublishedAgencies(db),
  ]);

  return (
    <CustomerProfileGuard
      initialProfileCompleted={auth.profileCompleted}
      initialFirstName={auth.firstName}
      initialLastName={auth.lastName}
    >
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-ink">پرونده‌های من</h2>
          <p className="mt-1 text-sm text-ink-muted">
            وضعیت، دو زمان مستقل رسیدگی، تمدید، خاتمه یا انتقال آگاهانه پرونده به دفتر دیگر.
          </p>
        </div>
        <CustomerCasesClient
          initialCases={data.cases}
          agencies={agencies.map((a) => ({ id: a.id, nameFa: a.nameFa }))}
          selectiveTransferEnabled={data.selectiveTransferEnabled}
        />
      </div>
    </CustomerProfileGuard>
  );
}
