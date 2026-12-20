"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  HANDLING_DURATION_CODES,
  HANDLING_DURATION_LABELS_FA,
  formatJalaliDateTime,
  type HandlingDurationCode,
} from "@/lib/timers";

type CustomerCaseRow = {
  id: string;
  agencyId: string;
  agencyNameFa: string;
  trackingCode: string;
  title: string;
  status: string;
  rejectionReason: string | null;
  responseDeadlineAt: string | Date;
  handlingStartedAt: string | Date | null;
  handlingExpiresAt: string | Date | null;
  selectedDuration: string;
};

type AgencyOpt = { id: string; nameFa: string };

const STATUS_FA: Record<string, string> = {
  PENDING_OFFICE_RESPONSE: "در انتظار پاسخ رسمی دفتر (۲۴ ساعت)",
  ACTIVE_HANDLING: "در حال رسیدگی",
  REJECTED_BY_OFFICE: "ردشده توسط دفتر",
  NO_RESPONSE: "بدون پاسخ در مهلت ۲۴ ساعته",
  EXPIRED: "پایان مدت رسیدگی",
  DEAL_CLOSED: "معامله انجام شد",
  CLOSED_BY_CUSTOMER: "خاتمه‌یافته توسط مشتری",
  TRANSFERRED: "منتقل‌شده به دفتر دیگر",
};

const TRANSFER_SECTION_OPTIONS = [
  { key: "BASIC_INFO", label: "اطلاعات پایه ملک / درخواست" },
  { key: "PRICE_AND_AREA", label: "قیمت، بودجه و متراژ" },
  { key: "DESCRIPTION", label: "توضیحات تکمیلی" },
  { key: "ATTACHMENTS", label: "مدارک و تصاویر پیوست" },
];

export function CustomerCasesClient({
  initialCases,
  agencies,
  selectiveTransferEnabled,
}: {
  initialCases: CustomerCaseRow[];
  agencies: AgencyOpt[];
  selectiveTransferEnabled: boolean;
}) {
  const [cases, setCases] = useState(initialCases);
  const [transferCaseId, setTransferCaseId] = useState<string | null>(null);
  const [targetAgencyId, setTargetAgencyId] = useState(agencies[0]?.id ?? "");
  const [durationCode, setDurationCode] = useState<HandlingDurationCode>("1M");
  const [checkedSections, setCheckedSections] = useState<string[]>(
    TRANSFER_SECTION_OPTIONS.map((o) => o.key)
  );
  const [consentChecked, setConsentChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/customer/cases");
    const data = await res.json();
    if (data.ok) setCases(data.cases);
  }

  async function handleRenew(id: string) {
    setMessage(null);
    const res = await fetch(`/api/v1/customer/cases/${id}/renew`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationCode: "1M" }),
    });
    const data = await res.json();
    setMessage(data.ok ? "پرونده با موفقیت تمدید شد." : data.message ?? "خطا در تمدید.");
    if (data.ok) await refresh();
  }

  async function handleClose(id: string) {
    setMessage(null);
    const res = await fetch(`/api/v1/customer/cases/${id}/close`, { method: "POST" });
    const data = await res.json();
    setMessage(data.ok ? "پرونده خاتمه یافت." : data.message ?? "خطا در خاتمه پرونده.");
    if (data.ok) await refresh();
  }

  async function handleTransferSubmit(caseId: string) {
    setMessage(null);
    const res = await fetch(`/api/v1/customer/cases/${caseId}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetAgencyId,
        durationCode,
        selectedSections: selectiveTransferEnabled ? checkedSections : undefined,
        consentConfirmed: consentChecked,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      setMessage("انتقال پرونده با موفقیت انجام شد و دسترسی دفتر قبلی لغو گردید.");
      setTransferCaseId(null);
      setConsentChecked(false);
      await refresh();
    } else {
      setMessage(data.message ?? "خطا در انتقال پرونده.");
    }
  }

  return (
    <div className="space-y-4">
      {message ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">{message}</p>
      ) : null}

      {cases.map((c) => {
        const canRenew = ["ACTIVE_HANDLING", "EXPIRED"].includes(c.status);
        const canTransfer = ![
          "TRANSFERRED",
          "DEAL_CLOSED",
          "CLOSED_BY_CUSTOMER",
        ].includes(c.status);

        return (
          <Card key={c.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">{c.title}</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  کد: <span className="font-mono">{c.trackingCode}</span> · دفتر مسئول:{" "}
                  {c.agencyNameFa}
                </p>
              </div>
              <Badge
                variant={
                  c.status === "ACTIVE_HANDLING" || c.status === "DEAL_CLOSED"
                    ? "brand"
                    : c.status === "PENDING_OFFICE_RESPONSE" || c.status === "NO_RESPONSE"
                    ? "warning"
                    : "neutral"
                }
              >
                {STATUS_FA[c.status] ?? c.status}
              </Badge>
            </div>

            <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
              <p>
                مهلت پاسخ ۲۴ ساعته دفتر:{" "}
                <span className="tabular-nums font-medium text-ink">
                  {formatJalaliDateTime(new Date(c.responseDeadlineAt), { includeTime: true })}
                </span>
              </p>
              <p>
                پایان مدت رسیدگی:{" "}
                <span className="tabular-nums font-medium text-ink">
                  {c.handlingExpiresAt
                    ? formatJalaliDateTime(new Date(c.handlingExpiresAt), { includeTime: true })
                    : "هنوز آغاز نشده (منتظر تأیید دفتر)"}
                </span>
              </p>
            </div>

            {c.rejectionReason ? (
              <p className="rounded-xl bg-surface-muted px-3 py-2 text-xs text-ink-muted">
                دلیل رد دفتر: {c.rejectionReason}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {canRenew ? (
                <button
                  type="button"
                  onClick={() => handleRenew(c.id)}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  تمدید ۱ ماهه
                </button>
              ) : null}
              {canTransfer ? (
                <button
                  type="button"
                  onClick={() => setTransferCaseId(transferCaseId === c.id ? null : c.id)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                >
                  انتقال به دفتر دیگر
                </button>
              ) : null}
              {canTransfer ? (
                <button
                  type="button"
                  onClick={() => handleClose(c.id)}
                  className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft"
                >
                  خاتمه پرونده
                </button>
              ) : null}
            </div>

            {transferCaseId === c.id ? (
              <div className="space-y-3 rounded-xl border border-border bg-canvas p-4 text-sm">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-ink">
                    انتخاب دفتر جدید
                    <select
                      value={targetAgencyId}
                      onChange={(e) => setTargetAgencyId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
                    >
                      {agencies
                        .filter((a) => a.id !== c.agencyId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nameFa}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-ink">
                    مدت رسیدگی جدید
                    <select
                      value={durationCode}
                      onChange={(e) => setDurationCode(e.target.value as HandlingDurationCode)}
                      className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
                    >
                      {HANDLING_DURATION_CODES.map((code) => (
                        <option key={code} value={code}>
                          {HANDLING_DURATION_LABELS_FA[code]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {selectiveTransferEnabled ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-ink">
                      انتخاب بخش‌ها و مدارک قابل انتقال به دفتر جدید:
                    </p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {TRANSFER_SECTION_OPTIONS.map((opt) => (
                        <label key={opt.key} className="flex items-center gap-2 text-xs text-ink-muted">
                          <input
                            type="checkbox"
                            checked={checkedSections.includes(opt.key)}
                            onChange={(e) =>
                              setCheckedSections((prev) =>
                                e.target.checked
                                  ? [...prev, opt.key]
                                  : prev.filter((k) => k !== opt.key)
                              )
                            }
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    حالت انتقال انتخابی در مدیریت مرکزی غیرفعال است؛ پرونده با اطلاعات پیش‌فرض منتقل می‌شود.
                  </p>
                )}

                <label className="flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                  />
                  تأیید می‌کنم که پرونده با تصمیم آگاهانه من منتقل شود و دسترسی دفتر قبلی لغو گردد.
                </label>

                <button
                  type="button"
                  disabled={!consentChecked || !targetAgencyId}
                  onClick={() => handleTransferSubmit(c.id)}
                  className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  تأیید نهایی انتقال
                </button>
              </div>
            ) : null}
          </Card>
        );
      })}

      {cases.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">هنوز فایلی یا درخواستی ثبت نکرده‌اید.</p>
        </Card>
      ) : null}
    </div>
  );
}
