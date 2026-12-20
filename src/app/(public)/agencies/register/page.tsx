import { redirect } from "next/navigation";
import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { AgencyRegisterForm } from "@/components/agencies/agency-register-form";
import { getCurrentSession } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export default async function AgencyRegisterPage() {
  const auth = await getCurrentSession();
  if (!auth) {
    redirect("/login?next=/agencies/register");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">درخواست عضویت دفتر املاک</h1>
        <p className="mt-2 text-sm text-ink-muted">
          پس از ثبت اطلاعات، دفتر شما با وضعیت «در انتظار بررسی» ایجاد می‌شود و پس از تأیید
          مدیریت مرکزی در سامانه فعال خواهد شد.
        </p>
        <Card className="mt-6">
          <AgencyRegisterForm />
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
