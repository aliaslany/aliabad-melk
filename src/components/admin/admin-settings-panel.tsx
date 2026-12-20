"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type SettingRow = {
  key: string;
  valueJson: unknown;
  description: string | null;
};

export function AdminSettingsPanel({ initialSettings }: { initialSettings: SettingRow[] }) {
  const [settings, setSettings] = useState(initialSettings);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function getValue<T>(key: string, fallback: T): T {
    const row = settings.find((s) => s.key === key);
    return (row?.valueJson as T) ?? fallback;
  }

  async function saveSetting(key: string, value: unknown) {
    setSavingKey(key);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/v1/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ذخیره تنظیم ناموفق بود.");
        return;
      }
      setSettings((prev) =>
        prev.map((row) => (row.key === key ? data.setting : row))
      );
      setFeedback(`تنظیم «${key}» با موفقیت ذخیره و در Audit Log ثبت شد.`);
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSavingKey(null);
    }
  }

  const selectiveTransfer = getValue<boolean>("transfer_selective_fields_enabled", true);
  const rejectionMode = getValue<"optional" | "required" | "disabled">(
    "rejection_reason_mode",
    "optional"
  );
  const slaHours = getValue<number>("default_response_sla_hours", 24);
  const referralEnabled = getValue<boolean>("referral_commission_enabled", false);
  const referralRate = getValue<{ status: string; rateBps: number | null }>(
    "referral_commission_rate_bps",
    { status: "UNDECIDED", rateBps: null }
  );

  return (
    <div className="space-y-4">
      {feedback ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">{feedback}</p>
      ) : null}
      {error ? (
        <p className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>
      ) : null}

      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-ink">
            چک‌باکس انتخاب مدارک و بخش‌ها هنگام انتقال پرونده
          </h2>
          <p className="mt-1 text-xs leading-6 text-ink-muted">
            در صورت فعال بودن، مشتری در زمان انتقال پرونده به دفتر جدید می‌تواند با چک‌باکس تعیین کند
            کدام اطلاعات و مدارک منتقل شوند. مقدار زمان انتقال در <span className="font-mono">case_transfer_history</span> ثبت می‌شود.
          </p>
        </div>
        <button
          type="button"
          disabled={savingKey === "transfer_selective_fields_enabled"}
          onClick={() =>
            saveSetting("transfer_selective_fields_enabled", !selectiveTransfer)
          }
          className={`shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            selectiveTransfer
              ? "bg-brand text-white hover:bg-brand-hover"
              : "border border-border bg-surface-muted text-ink"
          }`}
        >
          {selectiveTransfer ? "فعال (کلیک برای غیرفعال‌سازی)" : "غیرفعال (کلیک برای فعال‌سازی)"}
        </button>
      </Card>

      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-ink">ثبت دلیل رد درخواست توسط دفتر</h2>
          <p className="mt-1 text-xs text-ink-muted">
            تعیین می‌کند که آیا مدیر دفتر هنگام رد رسمی درخواست باید توضیحی قابل مشاهده برای مشتری بنویسد یا خیر.
          </p>
        </div>
        <select
          value={rejectionMode}
          disabled={savingKey === "rejection_reason_mode"}
          onChange={(e) => saveSetting("rejection_reason_mode", e.target.value)}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
        >
          <option value="optional">اختیاری</option>
          <option value="required">الزامی</option>
          <option value="disabled">غیرفعال</option>
        </select>
      </Card>

      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-ink">مهلت پاسخ رسمی دفتر (ساعت تقویمی ۲۴/۷)</h2>
          <p className="mt-1 text-xs text-ink-muted">مقدار استاندارد سند: ۲۴ ساعت تقویمی.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={168}
            value={slaHours}
            onChange={(e) => {
              const num = Number(e.target.value);
              setSettings((prev) =>
                prev.map((r) =>
                  r.key === "default_response_sla_hours" ? { ...r, valueJson: num } : r
                )
              );
            }}
            className="w-24 rounded-xl border border-border bg-surface px-3 py-2 text-center text-sm tabular-nums outline-none focus:border-brand"
          />
          <button
            type="button"
            disabled={savingKey === "default_response_sla_hours"}
            onClick={() => saveSetting("default_response_sla_hours", slaHours)}
            className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            ذخیره
          </button>
        </div>
      </Card>

      <Card className="border-warning/40 bg-warning-soft/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">حق‌الزحمه معرفی مؤثر (۰.۳٪ یا ۳٪)</h2>
          <Badge variant={referralEnabled ? "brand" : "warning"}>
            {referralEnabled ? "فعال" : "غیرفعال تا تعیین تکلیف نهایی"}
          </Badge>
        </div>
        <p className="mt-2 text-xs leading-6 text-ink-muted">
          وضعیت فعلی نرخ: <span className="font-mono">{referralRate.status}</span> (rateBps:{" "}
          <span className="font-mono">{referralRate.rateBps ?? "null"}</span>). تا پیش از ثبت نرخ
          قطعی و تأیید حقوقی، سیستم اجازه فعال‌سازی خودکار این نرخ را نمی‌دهد.
        </p>
      </Card>
    </div>
  );
}
