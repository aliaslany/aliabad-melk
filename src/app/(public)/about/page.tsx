import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">درباره علی‌آباد ملک</h1>
        <Card className="mt-6">
          <p className="text-sm leading-8 text-ink-muted">
            علی‌آباد ملک یک پلتفرم تخصصی برای مدیریت مستقل دفاتر املاک و ایجاد ارتباط شفاف و قابل پیگیری
            میان مشتریان و دفاتر در شهرستان علی‌آباد کتول است. این سامانه یک سایت آگهی عمومی نیست؛
            هر دفتر فضای کاری محرمانه و مستقل خودش را در اختیار دارد.
          </p>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
