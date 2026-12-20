import Link from "next/link";
import { ArrowLeft, Building2, Clock, ShieldCheck, Users } from "lucide-react";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6">
        <section className="rounded-3xl border border-border bg-surface p-8 sm:p-12">
          <Badge variant="brand">شهرستان علی‌آباد کتول، روستاها و مناطق ییلاقی</Badge>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
            علی‌آباد ملک؛ سامانه مدیریت مستقل دفاتر املاک و ارتباط مستقیم مشتریان
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-8 text-ink-muted">
            فایل ملکی یا درخواست خود را ثبت کنید، دفتر املاک موردنظرتان را انتخاب کنید،
            مدت رسیدگی را مشخص نمایید و روند رسیدگی را با مهلت رسمی ۲۴ ساعته پاسخ‌گویی
            پیگیری کنید.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/submit/file"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-hover"
            >
              ثبت فایل ملکی
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <Link
              href="/submit/request"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-canvas px-5 py-3 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand"
            >
              ثبت درخواست خرید یا اجاره
            </Link>
            <Link
              href="/agencies"
              className="inline-flex items-center gap-2 rounded-xl border border-border px-5 py-3 text-sm font-medium text-ink-muted transition hover:text-ink"
            >
              مشاهده دفاتر تأییدشده
            </Link>
          </div>
        </section>

        <section className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <Building2 className="h-6 w-6 text-brand" />
            <h2 className="mt-3 text-base font-bold text-ink">CRM مستقل برای هر دفتر</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              هر دفتر فضای کاری کاملاً مجزا با بانک فایل، بانک مشتری، مشاوران و گزارش‌های اختصاصی دارد.
            </p>
          </Card>
          <Card>
            <Clock className="h-6 w-6 text-brand" />
            <h2 className="mt-3 text-base font-bold text-ink">دو زمان مستقل و شفاف</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              مهلت پاسخ ۲۴ ساعته دفتر از ثبت شروع می‌شود؛ مدت رسیدگی انتخابی مشتری فقط پس از تأیید رسمی آغاز می‌گردد.
            </p>
          </Card>
          <Card>
            <Users className="h-6 w-6 text-brand" />
            <h2 className="mt-3 text-base font-bold text-ink">سطح دسترسی دقیق مشاور</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              مشاور فقط پرونده‌هایی را می‌بیند که مدیر دفتر به او ارجاع داده است؛ با ثبت کامل تاریخچه ارجاع.
            </p>
          </Card>
          <Card>
            <ShieldCheck className="h-6 w-6 text-brand" />
            <h2 className="mt-3 text-base font-bold text-ink">حریم خصوصی واقعی</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              هیچ فایل خصوصی، شماره تماس یا سند مالکیتی در سایت عمومی نمایش داده نمی‌شود و انتقال فقط با رضایت مشتری انجام می‌شود.
            </p>
          </Card>
        </section>

        <section className="mt-10 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <h2 className="text-lg font-bold text-ink">نقشه پنل‌های سامانه (فاز ۰ — آماده توسعه)</h2>
          <p className="mt-1 text-sm text-ink-muted">
            ساختار پنج‌گانه سامانه مطابق سند اجرایی و فنی پیاده‌سازی شده است:
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link href="/customer" className="rounded-xl border border-border p-4 transition hover:border-brand">
              <p className="font-semibold text-ink">پنل مشتری</p>
              <p className="mt-1 text-xs text-ink-muted">پیگیری پرونده، تمدید، خاتمه و انتقال آگاهانه</p>
            </Link>
            <Link href="/agency" className="rounded-xl border border-border p-4 transition hover:border-brand">
              <p className="font-semibold text-ink">پنل مدیر دفتر</p>
              <p className="mt-1 text-xs text-ink-muted">بانک فایل و مشتری، ارجاع، پیامک و گزارش‌ها</p>
            </Link>
            <Link href="/agent" className="rounded-xl border border-border p-4 transition hover:border-brand">
              <p className="font-semibold text-ink">پنل مشاور</p>
              <p className="mt-1 text-xs text-ink-muted">صرفاً پرونده‌های ارجاع‌شده و پیگیری‌های روزانه</p>
            </Link>
            <Link href="/admin" className="rounded-xl border border-border p-4 transition hover:border-brand">
              <p className="font-semibold text-ink">مدیریت مرکزی</p>
              <p className="mt-1 text-xs text-ink-muted">تأیید دفاتر، تنظیمات سامانه و گزارش‌های کلان</p>
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
