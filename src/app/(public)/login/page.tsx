import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { OtpLoginForm } from "@/components/auth/otp-login-form";
import {
  getCurrentSession,
  resolveHomeRouteForAuth,
} from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const auth = await getCurrentSession();
  if (auth) {
    redirect(resolveHomeRouteForAuth(auth));
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
        <Card className="w-full p-6 sm:p-8">
          <Badge variant="brand">ورود امن با رمز یک‌بارمصرف (OTP)</Badge>
          <h1 className="mt-3 text-xl font-bold text-ink">ورود یا ثبت‌نام</h1>
          <p className="mt-2 text-sm text-ink-muted">
            شماره موبایل خود را وارد کنید تا کد تأیید ۶ رقمی از طریق سامانه پیامکی ملی‌پیامک ارسال شود.
          </p>
          <Suspense fallback={<div className="mt-6 h-24 animate-pulse rounded-xl bg-surface-muted" />}>
            <OtpLoginForm />
          </Suspense>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
