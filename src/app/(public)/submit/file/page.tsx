import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const STEPS = [
  "انتخاب نوع معامله",
  "انتخاب نوع ملک",
  "انتخاب موقعیت جغرافیایی",
  "ثبت مشخصات اصلی ملک",
  "متراژ و ویژگی‌ها",
  "قیمت یا بودجه",
  "وضعیت سند و مدارک",
  "تصاویر و توضیحات",
  "اطلاعات مالک یا متقاضی",
  "تأیید رضایت و حریم خصوصی",
  "انتخاب دفتر املاک (پیش‌فرض: علی‌آباد ملک)",
  "انتخاب مدت رسیدگی (۳ روز تا ۶ ماه شمسی)",
];

export default function SubmitFilePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Badge variant="warning">فاز ۴ — اسکلت فرم هوشمند ۱۲ مرحله‌ای</Badge>
        <h1 className="mt-3 text-2xl font-bold text-ink">ثبت فایل ملکی</h1>
        <p className="mt-2 text-sm text-ink-muted">
          فیلدهای این فرم بر اساس نوع معامله و نوع ملک (آپارتمان، زمین، ویلا، باغ، تجاری و صنعتی) به‌صورت پویا تغییر می‌کنند.
        </p>

        <Card className="mt-6">
          <ol className="grid gap-3 sm:grid-cols-2">
            {STEPS.map((step, i) => (
              <li
                key={step}
                className="flex items-center gap-3 rounded-xl border border-border bg-canvas px-4 py-3 text-sm"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-ink tabular-nums">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
