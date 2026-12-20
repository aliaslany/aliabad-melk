import { PublicHeader } from "@/components/layout/public-header";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold text-ink">تماس با پشتیبانی</h1>
        <Card className="mt-6">
          <p className="text-sm leading-8 text-ink-muted">
            اطلاعات تماس رسمی مجموعه پس از تکمیل تنظیمات عمومی در پنل مدیریت مرکزی در این بخش نمایش داده خواهد شد.
          </p>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
