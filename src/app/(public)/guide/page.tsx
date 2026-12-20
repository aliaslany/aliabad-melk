import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";

export default function GuidePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">راهنمای دو زمان مستقل رسیدگی</h1>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Card>
            <h2 className="font-bold text-ink">۱. مهلت پاسخ‌گویی دفتر (۲۴ ساعت)</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              از لحظه ثبت نهایی درخواست توسط مشتری محاسبه می‌شود (۲۴/۷ تقویمی). مشاهده درخواست پاسخ رسمی
              محسوب نمی‌شود؛ فقط تأیید یا رد رسمی این مهلت را متوقف می‌کند.
            </p>
          </Card>
          <Card>
            <h2 className="font-bold text-ink">۲. مدت رسیدگی انتخابی مشتری</h2>
            <p className="mt-2 text-sm leading-7 text-ink-muted">
              گزینه‌های ۳، ۷، ۱۵ روز و ۱، ۲، ۳ یا ۶ ماه شمسی (تهران). این زمان فقط از لحظه تأیید رسمی
              دفتر آغاز می‌شود و ۲۴ ساعت پیش از پایان پیامک یادآوری ارسال می‌گردد.
            </p>
          </Card>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
