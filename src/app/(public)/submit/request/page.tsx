import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function SubmitRequestPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Badge variant="warning">فاز ۴ — ثبت درخواست خرید / رهن / اجاره / مشارکت / تهاتر</Badge>
        <h1 className="mt-3 text-2xl font-bold text-ink">ثبت درخواست ملکی</h1>
        <Card className="mt-6">
          <p className="text-sm leading-7 text-ink-muted">
            پس از احراز هویت با شماره موبایل (OTP)، درخواست شما صرفاً برای دفتر انتخاب‌شده ارسال می‌شود.
            دفتر ۲۴ ساعت تقویمی فرصت دارد درخواست را به‌صورت رسمی تأیید یا رد کند و مدت رسیدگی انتخابی شما
            (بر مبنای ماه‌های شمسی در منطقه زمانی تهران) پس از تأیید رسمی آغاز می‌گردد.
          </p>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
