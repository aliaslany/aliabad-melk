"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export type SmsTemplateRow = {
  eventCode: string;
  nameFa: string;
  melipayamakBodyId: string | null;
  bodyPreviewFa: string;
  isEnabled: boolean;
};

export function AdminSmsPanel({
  initialTemplates,
  providerName,
  creditBalance,
  fromLineConfigured,
  textFallbackEnabled,
}: {
  initialTemplates: SmsTemplateRow[];
  providerName: string;
  creditBalance?: number;
  fromLineConfigured: boolean;
  textFallbackEnabled?: boolean;
}) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function saveTemplate(row: SmsTemplateRow) {
    setBusyCode(row.eventCode);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/admin/sms/templates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventCode: row.eventCode,
          melipayamakBodyId: row.melipayamakBodyId || null,
          bodyPreviewFa: row.bodyPreviewFa,
          isEnabled: row.isEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback(data.message ?? "ذخیره قالب ناموفق بود.");
        return;
      }
      setFeedback(`قالب «${row.nameFa}» ذخیره شد.`);
    } finally {
      setBusyCode(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-ink-muted">سرویس‌دهنده فعال</p>
          <p className="mt-1 text-base font-bold text-ink font-mono">{providerName}</p>
        </div>
        <div>
          <p className="text-xs text-ink-muted">موجودی کل حساب ملی‌پیامک (مشترک)</p>
          <p className="mt-1 text-base font-bold text-brand tabular-nums">
            {creditBalance !== undefined ? creditBalance.toLocaleString("fa-IR") : "نامشخص"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={fromLineConfigured ? "brand" : "warning"}>
            {fromLineConfigured ? "خط ارسال گروهی تنظیم شده" : "خط ارسال گروهی هنوز تنظیم نشده"}
          </Badge>
          {textFallbackEnabled ? (
            <Badge variant="warning">ارسال متنی جایگزین بدون پترن فعال</Badge>
          ) : null}
        </div>
      </Card>

      {feedback ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{feedback}</p>
      ) : null}

      <div className="space-y-3">
        {templates.map((t) => (
          <Card key={t.eventCode} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">{t.nameFa}</p>
                <p className="font-mono text-xs text-ink-muted">{t.eventCode}</p>
              </div>
              <label className="flex items-center gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  checked={t.isEnabled}
                  onChange={(e) =>
                    setTemplates((prev) =>
                      prev.map((row) =>
                        row.eventCode === t.eventCode
                          ? { ...row, isEnabled: e.target.checked }
                          : row
                      )
                    )
                  }
                />
                فعال
              </label>
            </div>
            <textarea
              rows={2}
              value={t.bodyPreviewFa}
              onChange={(e) =>
                setTemplates((prev) =>
                  prev.map((row) =>
                    row.eventCode === t.eventCode
                      ? { ...row, bodyPreviewFa: e.target.value }
                      : row
                  )
                )
              }
              className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-xs outline-none focus:border-brand"
            />
            <p className="text-[11px] text-ink-muted">
              توجه: در ارسال پترن ملی‌پیامک، متن نهایی باید با الگوی تأییدشده <span className="font-mono">bodyId</span> هم‌خوانی داشته باشد.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                dir="ltr"
                placeholder="Melipayamak bodyId"
                value={t.melipayamakBodyId ?? ""}
                onChange={(e) =>
                  setTemplates((prev) =>
                    prev.map((row) =>
                      row.eventCode === t.eventCode
                        ? { ...row, melipayamakBodyId: e.target.value }
                        : row
                    )
                  )
                }
                className="w-52 rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-xs outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={busyCode === t.eventCode}
                onClick={() => saveTemplate(t)}
                className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                ذخیره الگو
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
