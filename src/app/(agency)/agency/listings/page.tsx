import { getDb } from "@/db";
import { getCurrentSession } from "@/modules/auth/session";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { listAgencyListings } from "@/modules/listings/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatToman, toPersianDigits } from "@/lib/persian";

export const dynamic = "force-dynamic";

export default async function AgencyListingsPage() {
  const auth = await getCurrentSession();
  if (!auth) return null;
  const { membership } = requireAgencyManager(auth);
  const listings = await listAgencyListings(
    getDb(),
    toDbContext(auth, { agencyId: membership.agencyId })
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">بانک فایل‌های اختصاصی دفتر</h2>
        <p className="mt-1 text-sm text-ink-muted">
          مفهوم «ملک» از «فایل معاملاتی» جدا است؛ تمامی فایل‌ها صرفاً در فضای کاری همین دفتر قابل مشاهده هستند.
        </p>
      </div>
      <div className="space-y-3">
        {listings.map((l) => (
          <Card key={l.id} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-ink">{l.propertyTitle}</p>
                <Badge variant="brand">{l.dealTypeNameFa}</Badge>
                <Badge variant="neutral">{l.propertyTypeNameFa}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                کد فایل: <span className="font-mono">{l.fileCode}</span> · {l.locationNameFa}
                {l.areaSqm ? ` · ${toPersianDigits(l.areaSqm)} متر` : ""}
              </p>
            </div>
            <div className="text-left">
              <p className="text-sm font-bold text-ink tabular-nums">
                {formatToman(l.priceTotalToman, { compact: true })}
              </p>
              <Badge variant="neutral">{l.status}</Badge>
            </div>
          </Card>
        ))}
        {listings.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">
              هنوز فایلی ثبت نشده است (ارسال از طریق API{" "}
              <span className="font-mono text-xs">POST /api/v1/agency/listings</span>).
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
