import Link from "next/link";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db";
import { listPublishedAgencies, type PublicAgencyDto } from "@/modules/agencies/service";

export const dynamic = "force-dynamic";

export default async function AgenciesPage() {
  let agencies: PublicAgencyDto[] = [];
  if (process.env.DATABASE_URL) {
    try {
      agencies = await listPublishedAgencies(getDb());
    } catch {
      agencies = [];
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-ink">دفاتر املاک تأییدشده</h1>
            <p className="mt-2 text-sm text-ink-muted">
              تنها اطلاعات عمومی و تأییدشده دفاتر در این صفحه نمایش داده می‌شود؛ هیچ فایل یا مشتری خصوصی منتشر نمی‌شود.
            </p>
          </div>
          <Link
            href="/agencies/register"
            className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover"
          >
            درخواست عضویت دفتر املاک
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agencies.map((agency) => (
            <Card key={agency.id}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">{agency.nameFa}</h2>
                {agency.isCentralDefault ? (
                  <Badge variant="brand">گزینه پیش‌فرض</Badge>
                ) : (
                  <Badge variant="neutral">تأییدشده</Badge>
                )}
              </div>
              {agency.publicBio ? (
                <p className="mt-2 text-sm leading-6 text-ink-muted">{agency.publicBio}</p>
              ) : null}
              {agency.publicAddress ? (
                <p className="mt-2 text-xs text-ink-muted">{agency.publicAddress}</p>
              ) : null}
              <Link
                href={`/agency/${encodeURIComponent(agency.slug)}`}
                className="mt-4 inline-block text-sm font-semibold text-brand hover:underline"
              >
                ورود با انتخاب پیش‌فرض این دفتر ←
              </Link>
            </Card>
          ))}

          {agencies.length === 0 ? (
            <Card className="sm:col-span-2 lg:col-span-3">
              <p className="text-sm text-ink-muted">
                در حال حاضر دفتری برای نمایش عمومی آماده نیست یا اتصال پایگاه داده برقرار نشده است.
              </p>
            </Card>
          ) : null}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
