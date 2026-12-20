import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
        <Card className="w-full p-6 sm:p-8">
          <Badge variant="brand">ورود امن با رمز یک‌بارمصرف (OTP)</Badge>
          <h1 className="mt-3 text-xl font-bold text-ink">ورود یا ثبت‌نام</h1>
          <p className="mt-2 text-sm text-ink-muted">
            شماره موبایل خود را وارد کنید تا کد تأیید از طریق سامانه پیامکی ملی‌پیامک ارسال شود.
          </p>
          <div className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-ink">
              شماره تلفن همراه
              <input
                type="tel"
                dir="ltr"
                placeholder="09xxxxxxxxx"
                disabled
                className="mt-1.5 w-full rounded-xl border border-border bg-canvas px-4 py-2.5 text-left text-sm outline-none"
              />
            </label>
            <button
              type="button"
              disabled
              className="w-full rounded-xl bg-brand/60 py-2.5 text-sm font-semibold text-white"
            >
              ارسال کد تأیید (فاز ۱)
            </button>
          </div>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
