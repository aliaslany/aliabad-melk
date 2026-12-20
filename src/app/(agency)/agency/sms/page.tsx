import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyCustomers } from "@/modules/customers/service";
import { listAgencyListings } from "@/modules/listings/service";
import { listAgencySmsHistory } from "@/modules/sms/bulk";
import { AgencySmsClient } from "@/components/agency/agency-sms-client";

export const dynamic = "force-dynamic";

export default async function AgencySmsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const ctx = toDbContext(auth, { agencyId: membership.agencyId });
  const db = getDb();

  const [listings, customers, history] = await Promise.all([
    listAgencyListings(db, ctx),
    listAgencyCustomers(db, ctx),
    listAgencySmsHistory(db, ctx),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">پنل پیامکی اختصاصی دفتر (ملی‌پیامک)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          ارسال تکی و گروهی فایل‌های اختصاصی به مشتریان همین دفتر با رعایت رضایت، جلوگیری از ارسال تکراری و دفتر کل داخلی مصرف.
        </p>
      </div>
      <AgencySmsClient
        listings={listings.map((l) => ({
          id: l.id,
          fileCode: l.fileCode,
          propertyTitle: l.propertyTitle,
        }))}
        customers={customers.map((c) => ({
          id: c.id,
          fullName: c.fullName,
          phone: c.phone,
          smsOptOut: c.smsOptOut,
        }))}
        initialBatches={history.batches}
      />
    </div>
  );
}
