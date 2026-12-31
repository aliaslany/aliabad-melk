import { getDb } from "@/db";
import { getSmsCreditAndLedgerSummary, listSmsTemplates } from "@/modules/sms/service";
import { AdminSmsPanel } from "@/components/admin/admin-sms-panel";

export const dynamic = "force-dynamic";

export default async function AdminSmsPage() {
  const db = getDb();
  const [templates, summary] = await Promise.all([
    listSmsTemplates(db),
    getSmsCreditAndLedgerSummary(db),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">قالب‌های پیامکی ملی‌پیامک و اعتبار</h2>
        <p className="mt-1 text-sm text-ink-muted">
          شناسه‌های پترن تأییدشده (<span className="font-mono text-xs">bodyId</span>) را برای ارسال خدماتی OTP و رویدادهای پرونده ثبت کنید.
        </p>
      </div>
      <AdminSmsPanel
        initialTemplates={templates}
        providerName={summary.provider}
        creditBalance={summary.credit.creditBalance}
        fromLineConfigured={summary.fromLineConfigured}
        textFallbackEnabled={summary.textFallbackEnabled}
      />
    </div>
  );
}
