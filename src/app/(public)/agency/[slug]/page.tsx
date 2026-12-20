import Link from "next/link";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export default async function AgencyLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Card className="p-8">
          <Badge variant="brand">لینک اختصاصی دفتر</Badge>
          <h1 className="mt-3 text-2xl font-bold text-ink">
            ثبت فایل یا درخواست با پیش‌انتخاب دفتر: <span className="font-mono text-lg">{slug}</span>
          </h1>
          <p className="mt-3 text-sm leading-7 text-ink-muted">
            چون از لینک اختصاصی این دفتر وارد شده‌اید، این دفتر در انتهای فرم به‌صورت پیش‌فرض انتخاب می‌شود؛
            اما همچنان امکان تغییر دفتر برای شما محفوظ است.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/submit/file?agency=${encodeURIComponent(slug)}`}
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              ثبت فایل ملکی
            </Link>
            <Link
              href={`/submit/request?agency=${encodeURIComponent(slug)}`}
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
