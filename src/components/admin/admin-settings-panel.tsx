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
    "required"
  );
  const slaHours = getValue<number>("default_response_sla_hours", 24);
  const preSlaWarnHours = getValue<number>("pre_sla_warning_hours_default", 4);
  const preExpiryHours = getValue<number>("pre_handling_expiry_reminder_hours", 24);
  const approvedRemindHours = getValue<number>("approved_duration_reminder_hours", 24);
  const approvedExpiryHours = getValue<number>("approved_duration_expiry_hours", 72);
  const revisionRemindHours = getValue<number>("needs_revision_reminder_hours", 24);
  const revisionExpiryHours = getValue<number>("needs_revision_expiry_hours", 168);
  const smsMaxAttempts = getValue<number>("sms_retry_max_attempts", 3);
  const durationAnchor = getValue<"OFFICE_ACCEPTED_AT" | "DURATION_SELECTED_AT">(
    "handling_duration_anchor",
    "OFFICE_ACCEPTED_AT"
  );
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

      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-ink">مبنای شروع شمارش مدت رسیدگی</h2>
          <p className="mt-1 text-xs text-ink-muted">
            تعیین می‌کند پس از انتخاب مدت توسط مشتری، تایمر از زمان تأیید دفتر محاسبه شود یا از زمان انتخاب مدت.
          </p>
        </div>
        <select
          value={durationAnchor}
          disabled={savingKey === "handling_duration_anchor"}
          onChange={(e) => saveSetting("handling_duration_anchor", e.target.value)}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
        >
          <option value="OFFICE_ACCEPTED_AT">زمان تأیید دفتر (مطابق سند)</option>
          <option value="DURATION_SELECTED_AT">زمان انتخاب مدت توسط مشتری</option>
        </select>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-ink">هشدار پیش از پایان SLA دفتر (ساعت)</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={24}
              value={preSlaWarnHours}
              onChange={(e) =>
                setSettings((prev) =>
                  prev.map((r) =>
                    r.key === "pre_sla_warning_hours_default"
                      ? { ...r, valueJson: Number(e.target.value) }
                      : r
                  )
                )
              }
              className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => saveSetting("pre_sla_warning_hours_default", preSlaWarnHours)}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
            >
              ذخیره
            </button>
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-ink">یادآوری پایان مدت رسیدگی (ساعت قبل)</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={168}
              value={preExpiryHours}
              onChange={(e) =>
                setSettings((prev) =>
                  prev.map((r) =>
                    r.key === "pre_handling_expiry_reminder_hours"
                      ? { ...r, valueJson: Number(e.target.value) }
                      : r
                  )
                )
              }
              className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => saveSetting("pre_handling_expiry_reminder_hours", preExpiryHours)}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
            >
              ذخیره
            </button>
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-ink">حداکثر تلاش مجدد پیامک ناموفق</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={10}
              value={smsMaxAttempts}
              onChange={(e) =>
                setSettings((prev) =>
                  prev.map((r) =>
                    r.key === "sms_retry_max_attempts"
                      ? { ...r, valueJson: Number(e.target.value) }
                      : r
                  )
                )
              }
              className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => saveSetting("sms_retry_max_attempts", smsMaxAttempts)}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
            >
              ذخیره
            </button>
          </div>
        </div>
        <div className="space-y-1.5 border-t border-border pt-3">
          <p className="text-xs font-bold text-ink">
            یادآوری و بایگانی خودکار پرونده «تأییدشده در انتظار انتخاب مدت» (ساعت)
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              یادآوری:
              <input
                type="number"
                min={1}
                max={168}
                value={approvedRemindHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev.map((r) =>
                      r.key === "approved_duration_reminder_hours"
                        ? { ...r, valueJson: Number(e.target.value) }
                        : r
                    )
                  )
                }
                className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={() => saveSetting("approved_duration_reminder_hours", approvedRemindHours)}
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
            >
              ذخیره
            </button>
            <label className="flex items-center gap-1.5">
              بایگانی:
              <input
                type="number"
                min={2}
                max={720}
                value={approvedExpiryHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev.map((r) =>
                      r.key === "approved_duration_expiry_hours"
                        ? { ...r, valueJson: Number(e.target.value) }
                        : r
                    )
                  )
                }
                className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={() => saveSetting("approved_duration_expiry_hours", approvedExpiryHours)}
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
            >
              ذخیره
            </button>
          </div>
        </div>
        <div className="space-y-1.5 border-t border-border pt-3">
          <p className="text-xs font-bold text-ink">
            یادآوری و بایگانی خودکار پرونده «نیازمند اصلاح» (ساعت)
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              یادآوری:
              <input
                type="number"
                min={1}
                max={336}
                value={revisionRemindHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev.map((r) =>
                      r.key === "needs_revision_reminder_hours"
                        ? { ...r, valueJson: Number(e.target.value) }
                        : r
                    )
                  )
                }
                className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={() => saveSetting("needs_revision_reminder_hours", revisionRemindHours)}
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
            >
              ذخیره
            </button>
            <label className="flex items-center gap-1.5">
              بایگانی:
              <input
                type="number"
                min={2}
                max={1440}
                value={revisionExpiryHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev.map((r) =>
                      r.key === "needs_revision_expiry_hours"
                        ? { ...r, valueJson: Number(e.target.value) }
                        : r
                    )
                  )
                }
                className="w-20 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-center tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={() => saveSetting("needs_revision_expiry_hours", revisionExpiryHours)}
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
            >
              ذخیره
            </button>
          </div>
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
