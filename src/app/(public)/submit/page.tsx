import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { IntakeWizard } from "@/components/forms/intake-wizard";
import { getDb } from "@/db";
import { listPublishedAgencies } from "@/modules/agencies/service";
import { getCurrentSession } from "@/modules/auth/session";
import { getCatalogSnapshot } from "@/modules/catalog/service";
import { getDraftSubmission } from "@/modules/requests/service";

export const dynamic = "force-dynamic";

export default async function UnifiedSubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ agency?: string; kind?: string; draft?: string }>;
}) {
  const { agency, kind: rawKind, draft: draftId } = await searchParams;
  const db = getDb();
  const [auth, catalog, agencies] = await Promise.all([
    getCurrentSession(),
    getCatalogSnapshot(db),
    listPublishedAgencies(db),
  ]);
  const initialDraft =
    auth && draftId && /^[0-9a-f-]{36}$/i.test(draftId)
      ? await getDraftSubmission(db, { customerUserId: auth.userId, draftCaseId: draftId })
      : null;
  const kind = initialDraft?.kind ?? (rawKind === "request" ? "CLIENT_REQUEST" : "PROPERTY_FILE");

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">
          {initialDraft ? "ادامه تکمیل پیش‌نویس" : "ثبت فایل یا درخواست ملکی"}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          در ۶ مرحله کوتاه می‌توانید یک یا چند جایگاه ثبت کنید؛ برای هر جایگاه یک پرونده مستقل با
          کد پیگیری جداگانه ایجاد می‌شود.
        </p>
        <Card className="mt-6">
          <IntakeWizard
            kind={kind}
            locations={catalog.locations.filter((l) => l.isActive)}
            dealTypes={catalog.dealTypes.filter((d) => d.isActive)}
            propertyTypes={catalog.propertyTypes.filter((p) => p.isActive)}
            agencies={agencies}
            preselectedSlug={agency}
            isAuthenticated={Boolean(auth)}
            initialProfileCompleted={auth?.profileCompleted ?? false}
            initialFirstName={auth?.firstName}
            initialLastName={auth?.lastName}
            initialDraft={initialDraft}
          />
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
