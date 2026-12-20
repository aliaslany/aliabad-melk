import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

export default function AgenciesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">دفاتر املاک تأییدشده</h1>
        <p className="mt-2 text-sm text-ink-muted">
          تنها اطلاعات عمومی و تأییدشده دفاتر در این صفحه نمایش داده می‌شود؛ هیچ فایل یا مشتری خصوصی منتشر نمی‌شود.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">علی‌آباد ملک</h2>
              <Badge variant="brand">گزینه پیش‌فرض</Badge>
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              دفتر مرکزی سامانه علی‌آباد ملک — آماده پذیرش پرونده‌های فروش، خرید، رهن، اجاره و مشارکت.
            </p>
            <Link
              href="/agency/aliabad-melk"
              className="mt-4 inline-block text-sm font-semibold text-brand hover:underline"
            >
              ورود با انتخاب پیش‌فرض این دفتر ←
            </Link>
          </Card>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
