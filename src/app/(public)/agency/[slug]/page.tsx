import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { AgencyShareBar } from "@/components/agency/agency-share-bar";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import { formatToman, toPersianDigits } from "@/lib/persian";
import {
  getPublishedAgencyBySlugOrRedirect,
  listPublicAgencyConsultants,
  listPublicAgencyListings,
} from "@/modules/agencies/service";

export const dynamic = "force-dynamic";

export default async function AgencyLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!process.env.DATABASE_URL) {
    notFound();
  }
  const db = getDb();
  const resolved = await getPublishedAgencyBySlugOrRedirect(db, slug).catch(() => null);

  if (!resolved) {
    notFound();
  }
  if (resolved.redirectedFromSlug) {
    permanentRedirect(`/agency/${resolved.agency.slug}`);
  }

  const agency = resolved.agency;
  const [consultants, publicListings] = await Promise.all([
    agency.showConsultantsPublicly ? listPublicAgencyConsultants(db, agency.id) : Promise.resolve([]),
    listPublicAgencyListings(db, agency.id),
  ]);

  const siteUrl = getEnv().SITE_URL.replace(/\/+$/, "");
  const shareUrl = `${siteUrl}/agency/${encodeURIComponent(agency.slug)}`;

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <Card className="overflow-hidden p-0">
          {agency.publicBannerUrl ? (
            <div className="h-40 w-full bg-surface-muted sm:h-52">
              <img
                src={agency.publicBannerUrl}
                alt={`بنر ${agency.nameFa}`}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="h-24 w-full bg-gradient-to-l from-brand to-brand/70" />
          )}

          <div className="p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  {agency.publicLogoUrl ? (
                    <img
                      src={agency.publicLogoUrl}
                      alt={`لوگوی ${agency.nameFa}`}
                      className="h-14 w-14 rounded-2xl border border-border bg-surface object-cover"
                    />
                  ) : null}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">دفتر مجازی تأییدشده</Badge>
                      {agency.isCentralDefault ? <Badge variant="neutral">گزینه پیش‌فرض</Badge> : null}
                    </div>
                    <h1 className="mt-1.5 text-2xl font-bold text-ink">{agency.nameFa}</h1>
                  </div>
                </div>

                {agency.publicBio ? (
                  <p className="max-w-2xl text-sm leading-7 text-ink-muted">{agency.publicBio}</p>
                ) : null}
                {agency.publicAddress ? (
                  <p className="text-xs text-ink-muted">نشانی: {agency.publicAddress}</p>
                ) : null}
                {agency.workingHoursFa ? (
                  <p className="text-xs text-ink-muted">ساعات کاری: {agency.workingHoursFa}</p>
                ) : null}

                <div className="pt-2">
                  <AgencyShareBar
                    shareUrl={shareUrl}
                    agencyNameFa={agency.nameFa}
                    publicPhone={agency.publicPhone}
                    latitude={agency.latitude}
                    longitude={agency.longitude}
                  />
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-center gap-2 rounded-2xl border border-border bg-canvas p-3">
                <img
                  src={`/api/v1/agencies/${encodeURIComponent(agency.slug)}/qr?format=svg&size=256`}
                  alt={`کد QR اختصاصی ${agency.nameFa}`}
                  className="h-28 w-28 rounded-lg bg-white p-1"
                />
                <p className="text-[11px] font-medium text-ink-muted">QR پایدار دفتر</p>
                <div className="flex gap-1.5 text-[11px]">
                  <a
                    href={`/api/v1/agencies/${encodeURIComponent(agency.slug)}/qr?format=svg&size=1024&download=1`}
                    className="rounded-lg border border-border bg-surface px-2.5 py-1 text-ink hover:border-brand"
                  >
                    دانلود SVG
                  </a>
                  <a
                    href={`/api/v1/agencies/${encodeURIComponent(agency.slug)}/qr?format=png&size=1024&download=1`}
                    className="rounded-lg border border-border bg-surface px-2.5 py-1 text-ink hover:border-brand"
                  >
                    دانلود PNG
                  </a>
                </div>
              </div>
            </div>

            <p className="mt-5 text-xs leading-6 text-ink-muted">
              چون از صفحه اختصاصی این دفتر وارد شده‌اید، «{agency.nameFa}» به‌صورت پیش‌فرض انتخاب می‌شود؛
              اما همچنان امکان تغییر دفتر در فرم ثبت برای شما محفوظ است.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href={`/submit/file?agency=${encodeURIComponent(agency.slug)}`}
                className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
              >
                ثبت فایل ملکی در این دفتر
              </Link>
              <Link
                href={`/submit/request?agency=${encodeURIComponent(agency.slug)}`}
                className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-ink hover:border-brand"
              >
                ثبت درخواست ملکی در این دفتر
              </Link>
            </div>
          </div>
        </Card>

        {publicListings.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-ink">
              فایل‌های منتخب عمومی ({toPersianDigits(publicListings.length)})
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {publicListings.map((l) => (
                <Card key={l.id} className="flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="brand">{l.dealTypeNameFa}</Badge>
                      <Badge variant="neutral">{l.propertyTypeNameFa}</Badge>
                    </div>
                    <h3 className="mt-2 font-bold text-ink">{l.title}</h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      {l.locationNameFa}
                      {l.areaSqm ? ` · ${toPersianDigits(l.areaSqm)} متر` : ""}
                      {l.rooms != null ? ` · ${toPersianDigits(l.rooms)} خواب` : ""}
                    </p>
                    {l.description ? (
                      <p className="mt-2 line-clamp-2 text-xs leading-5 text-ink-muted">
                        {l.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <span className="font-mono text-ink-muted">{l.fileCode}</span>
                    <span className="font-bold text-brand tabular-nums">
                      {l.priceTotalToman
                        ? formatToman(l.priceTotalToman, { compact: true })
                        : l.depositToman
                        ? `رهن ${formatToman(l.depositToman, { compact: true })}`
                        : "توافقی"}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        {consultants.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-ink">تیم و مشاوران دفتر</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {consultants.map((c, idx) => (
                <Card key={`${c.displayName}-${idx}`} className="p-4">
                  <p className="text-sm font-bold text-ink">{c.displayName}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">{c.titleFa ?? "مشاور املاک"}</p>
                </Card>
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <PublicFooter />
    </div>
  );
}
