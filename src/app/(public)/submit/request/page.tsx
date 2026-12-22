import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { IntakeWizard } from "@/components/forms/intake-wizard";
import { getDb } from "@/db";
import { listPublishedAgencies } from "@/modules/agencies/service";
import { getCurrentSession } from "@/modules/auth/session";
import { getCatalogSnapshot } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function SubmitRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ agency?: string }>;
}) {
  const { agency } = await searchParams;
  const db = getDb();
  const [auth, catalog, agencies] = await Promise.all([
    getCurrentSession(),
    getCatalogSnapshot(db),
    listPublishedAgencies(db),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">ثبت درخواست ملکی</h1>
        <p className="mt-2 text-sm text-ink-muted">
          پس از ثبت نهایی، دفتر انتخاب‌شده ۲۴ ساعت تقویمی فرصت پاسخ رسمی دارد و مدت رسیدگی انتخابی شما
          (بر مبنای ماه‌های شمسی در تهران) از لحظه تأیید دفتر آغاز می‌گردد.
        </p>
        <Card className="mt-6">
          <IntakeWizard
            kind="CLIENT_REQUEST"
            locations={catalog.locations.filter((l) => l.isActive)}
            dealTypes={catalog.dealTypes.filter((d) => d.isActive)}
            propertyTypes={catalog.propertyTypes.filter((p) => p.isActive)}
            agencies={agencies}
            preselectedSlug={agency}
            isAuthenticated={Boolean(auth)}
            initialProfileCompleted={auth?.profileCompleted ?? false}
            initialFirstName={auth?.firstName}
            initialLastName={auth?.lastName}
          />
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
