import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getDb } from "@/db";
import { getPublishedAgencyBySlug } from "@/modules/agencies/service";

export const dynamic = "force-dynamic";

export default async function AgencyLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const agency = process.env.DATABASE_URL
    ? await getPublishedAgencyBySlug(getDb(), slug).catch(() => null)
    : null;

  if (!agency) {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Card className="p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">لینک اختصاصی دفتر</Badge>
            {agency.isCentralDefault ? <Badge variant="neutral">گزینه پیش‌فرض</Badge> : null}
          </div>
          <h1 className="mt-3 text-2xl font-bold text-ink">{agency.nameFa}</h1>
          {agency.publicBio ? (
            <p className="mt-3 text-sm leading-7 text-ink-muted">{agency.publicBio}</p>
          ) : null}
          {agency.publicAddress ? (
            <p className="mt-2 text-xs text-ink-muted">نشانی: {agency.publicAddress}</p>
          ) : null}
          {agency.publicPhone ? (
            <p className="mt-1 text-xs text-ink-muted" dir="ltr">
              {agency.publicPhone}
            </p>
          ) : null}
          <p className="mt-4 text-xs leading-6 text-ink-muted">
            چون از لینک اختصاصی این دفتر وارد شده‌اید، «{agency.nameFa}» در انتهای فرم به‌صورت پیش‌فرض
            انتخاب می‌شود؛ اما همچنان امکان تغییر دفتر برای شما محفوظ است.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/submit/file?agency=${encodeURIComponent(agency.slug)}`}
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              ثبت فایل ملکی
            </Link>
            <Link
              href={`/submit/request?agency=${encodeURIComponent(agency.slug)}`}
              className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-ink hover:border-brand"
            >
              ثبت درخواست ملکی
            </Link>
          </div>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
