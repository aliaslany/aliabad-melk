"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";

export function AgencySettingsClient({
  agencySlug,
  agencyNameFa,
  siteUrl,
  initialSettings,
}: {
  agencySlug: string;
  agencyNameFa: string;
  siteUrl: string;
  initialSettings: {
    customSmsSender: string | null;
    smsSignature: string | null;
    defaultResponseNotifyPhone: string | null;
    preSlaWarningHours: number;
  } | null;
}) {
  const fullReferralUrl = `${siteUrl.replace(/\/+$/, "")}/agency/${agencySlug}`;
  const [copied, setCopied] = useState(false);
  const [customSmsSender, setCustomSmsSender] = useState(initialSettings?.customSmsSender ?? "");
  const [smsSignature, setSmsSignature] = useState(initialSettings?.smsSignature ?? "");
  const [notifyPhone, setNotifyPhone] = useState(
    initialSettings?.defaultResponseNotifyPhone ?? ""
  );
  const [preSlaHours, setPreSlaHours] = useState(initialSettings?.preSlaWarningHours ?? 4);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function copyLink() {
    await navigator.clipboard.writeText(fullReferralUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/agency/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customSmsSender: customSmsSender || null,
        smsSignature: smsSignature || null,
        defaultResponseNotifyPhone: notifyPhone || null,
        preSlaWarningHours: Number(preSlaHours),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ذخیره تنظیمات ناموفق بود.");
      return;
    }
    setFeedback("تنظیمات دفتر با موفقیت ذخیره شد.");
  }

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm font-bold text-ink">لینک اختصاصی جذب مشتری ({agencyNameFa})</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p
            className="flex-1 rounded-xl bg-canvas px-4 py-2.5 font-mono text-sm text-brand"
            dir="ltr"
          >
            {fullReferralUrl}
          </p>
          <button
            type="button"
            onClick={copyLink}
            className="rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            {copied ? "کپی شد" : "کپی لینک"}
          </button>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          مشتریانی که از این لینک وارد می‌شوند، این دفتر را به‌صورت پیش‌فرض انتخاب‌شده می‌بینند.
        </p>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">تنظیمات اطلاع‌رسانی و پیامک دفتر</h3>
        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              شماره موبایل هشدار درخواست جدید
              <input
                dir="ltr"
                value={notifyPhone}
                onChange={(e) => setNotifyPhone(e.target.value)}
                placeholder="0911xxxxxxx"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              هشدار پیش از پایان مهلت ۲۴ ساعته (ساعت مانده)
              <input
                type="number"
                min={1}
                max={23}
                value={preSlaHours}
                onChange={(e) => setPreSlaHours(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              خط فرستنده اختصاصی ملی‌پیامک (اختیاری)
              <input
                dir="ltr"
                value={customSmsSender}
                onChange={(e) => setCustomSmsSender(e.target.value)}
                placeholder="پیش‌فرض سامانه"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              امضای پیامکی دفتر (اختیاری)
              <input
                value={smsSignature}
                onChange={(e) => setSmsSignature(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              />
            </label>
          </div>
          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> : null}
          {feedback ? <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{feedback}</p> : null}
          <button
            type="submit"
            className="rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            ذخیره تنظیمات
          </button>
        </form>
      </Card>
    </div>
  );
}
