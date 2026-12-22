"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FileUploader, type UploadedDocItem } from "@/components/forms/file-uploader";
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
  submissionGroupId?: string | null;
  customerRoleCode?: string | null;
  title: string;
  description?: string | null;
  priceTotalToman?: number | null;
  status: string;
  rejectionReason: string | null;
  revisionNote?: string | null;
  responseDeadlineAt: string | Date | null;
  handlingStartedAt: string | Date | null;
  handlingExpiresAt: string | Date | null;
  selectedDuration: string | null;
};

type AgencyOpt = { id: string; nameFa: string };

type VersionItem = {
  id: string;
  versionNumber: number;
  status: string;
  isCurrent: boolean;
  changeSummary: string | null;
  reviewNote: string | null;
  createdAt: string;
};

const STATUS_FA: Record<string, string> = {
  DRAFT: "پیش‌نویس (تایمر شروع نشده)",
  PENDING_OFFICE_RESPONSE: "ارسال‌شده / در انتظار بررسی دفتر",
  NEEDS_REVISION: "نیازمند اصلاح",
  APPROVED: "تأییدشده — در انتظار تعیین مدت رسیدگی",
  ACTIVE_HANDLING: "در حال پیگیری",
  REJECTED_BY_OFFICE: "ردشده توسط دفتر",
  NO_RESPONSE: "بدون پاسخ در مهلت ۲۴ ساعته",
  EXPIRED: "پایان مهلت رسیدگی",
  DEAL_CLOSED: "معامله انجام شد",
  CLOSED_BY_CUSTOMER: "خاتمه‌یافته توسط مشتری",
  TRANSFERRED: "منتقل‌شده به دفتر دیگر",
  ARCHIVED: "بایگانی‌شده / غیرفعال",
};

const VERSION_STATUS_FA: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  PENDING_REVIEW: "در انتظار بررسی دفتر",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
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
  const [showArchived, setShowArchived] = useState(false);

  const [transferCaseId, setTransferCaseId] = useState<string | null>(null);
  const [targetAgencyId, setTargetAgencyId] = useState(agencies[0]?.id ?? "");
  const [durationCode, setDurationCode] = useState<HandlingDurationCode>("1M");
  const [checkedSections, setCheckedSections] = useState<string[]>(
    TRANSFER_SECTION_OPTIONS.map((o) => o.key)
  );
  const [consentChecked, setConsentChecked] = useState(false);

  // Duration pick for APPROVED cases
  const [durationPickByCase, setDurationPickByCase] = useState<Record<string, HandlingDurationCode>>({});

  // Revision / Version Edit drawer
  const [editCaseId, setEditCaseId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<"RESUBMIT" | "VERSION">("VERSION");
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editDocs, setEditDocs] = useState<UploadedDocItem[]>([]);

  // Version & history inspector
  const [detailCaseId, setDetailCaseId] = useState<string | null>(null);
  const [detailVersions, setDetailVersions] = useState<VersionItem[]>([]);
  const [detailDocs, setDetailDocs] = useState<Array<{ documentId: string; originalName: string; signedUrl: string }>>([]);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/customer/cases");
    const data = await res.json();
    if (data.ok) setCases(data.cases);
  }

  async function openHistory(caseId: string) {
    if (detailCaseId === caseId) {
      setDetailCaseId(null);
      return;
    }
    const res = await fetch(`/api/v1/customer/cases/${caseId}`);
    const data = await res.json();
    if (data.ok) {
      setDetailCaseId(caseId);
      setDetailVersions(data.versions ?? []);
      setDetailDocs(data.documents ?? []);
    }
  }

  async function handleSetDuration(caseId: string) {
    setError(null);
    setMessage(null);
    const chosen = durationPickByCase[caseId] ?? "1M";
    const res = await fetch(`/api/v1/customer/cases/${caseId}/duration`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationCode: chosen }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت مدت رسیدگی ناموفق بود.");
      return;
    }
    setMessage("مدت رسیدگی ثبت شد و شمارش از زمان تأیید دفتر آغاز گردید.");
    await refresh();
  }

  function startEdit(c: CustomerCaseRow, mode: "RESUBMIT" | "VERSION") {
    setEditCaseId(c.id);
    setEditMode(mode);
    setEditTitle(c.title);
    setEditPrice(c.priceTotalToman != null ? String(c.priceTotalToman) : "");
    setEditDesc(c.description ?? "");
    setEditSummary("");
    setEditDocs([]);
  }

  async function submitEdit(caseId: string) {
    setError(null);
    setMessage(null);
    const url =
      editMode === "RESUBMIT"
        ? `/api/v1/customer/cases/${caseId}/resubmit`
        : `/api/v1/customer/cases/${caseId}/versions`;
    const body =
      editMode === "RESUBMIT"
        ? {
            title: editTitle,
            priceTotalToman: editPrice ? Number(editPrice) : null,
            description: editDesc || null,
            documentIds: editDocs.map((d) => d.id),
            note: editSummary || undefined,
          }
        : {
            title: editTitle,
            priceTotalToman: editPrice ? Number(editPrice) : null,
            description: editDesc || null,
            documentIds: editDocs.length > 0 ? editDocs.map((d) => d.id) : undefined,
            changeSummary: editSummary || "درخواست ویرایش مشتری",
          };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت تغییرات ناموفق بود.");
      return;
    }
    setMessage(
      editMode === "RESUBMIT"
        ? "اصلاحات ثبت و پرونده مجدداً برای بررسی ۲۴ ساعته دفتر ارسال شد."
        : "نسخه ویرایشی جدید با وضعیت «در انتظار بررسی» ساخته شد؛ نسخه قبلی تا تأیید دفتر معتبر باقی می‌ماند."
    );
    setEditCaseId(null);
    await refresh();
  }

  async function handleRenew(id: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/customer/cases/${id}/renew`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationCode: "1M" }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "خطا در تمدید.");
      return;
    }
    setMessage("پرونده با موفقیت تمدید شد.");
    await refresh();
  }

  async function handleArchive(id: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/customer/cases/${id}/archive`, { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "خطا در بایگانی پرونده.");
      return;
    }
    setMessage("پرونده بایگانی شد و تاریخچه آن محفوظ باقی ماند.");
    await refresh();
  }

  async function handleTransferSubmit(caseId: string) {
    setError(null);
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
      setError(data.message ?? "خطا در انتقال پرونده.");
    }
  }

  const visibleCases = showArchived ? cases : cases.filter((c) => c.status !== "ARCHIVED");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowArchived(false)}
            className={`rounded-lg px-3 py-1.5 font-medium ${!showArchived ? "bg-brand text-white" : "bg-surface-muted text-ink"}`}
          >
            فعال و جاری
          </button>
          <button
            type="button"
            onClick={() => setShowArchived(true)}
            className={`rounded-lg px-3 py-1.5 font-medium ${showArchived ? "bg-brand text-white" : "bg-surface-muted text-ink"}`}
          >
            همه (با بایگانی)
          </button>
        </div>
      </div>

      {message ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">{message}</p>
      ) : null}
      {error ? (
        <p className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>
      ) : null}

      {visibleCases.map((c) => {
        const canRenew = ["ACTIVE_HANDLING", "EXPIRED"].includes(c.status);
        const canTransfer = ![
          "DRAFT",
          "TRANSFERRED",
          "DEAL_CLOSED",
          "CLOSED_BY_CUSTOMER",
          "ARCHIVED",
        ].includes(c.status);
        const canArchive = !["ARCHIVED", "DEAL_CLOSED"].includes(c.status);

        return (
          <Card key={c.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">{c.title}</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  کد: <span className="font-mono">{c.trackingCode}</span> · دفتر مسئول:{" "}
                  {c.agencyNameFa}
                  {c.submissionGroupId ? " · ثبت‌شده در گروه چندجایگاهی" : ""}
                </p>
              </div>
              <Badge
                variant={
                  c.status === "ACTIVE_HANDLING" || c.status === "DEAL_CLOSED" || c.status === "APPROVED"
                    ? "brand"
                    : c.status === "PENDING_OFFICE_RESPONSE" ||
                      c.status === "NO_RESPONSE" ||
                      c.status === "NEEDS_REVISION"
                    ? "warning"
                    : "neutral"
                }
              >
                {STATUS_FA[c.status] ?? c.status}
              </Badge>
            </div>

            {c.status !== "DRAFT" ? (
              <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
                <p>
                  مهلت پاسخ ۲۴ ساعته دفتر:{" "}
                  <span className="tabular-nums font-medium text-ink">
                    {c.responseDeadlineAt
                      ? formatJalaliDateTime(new Date(c.responseDeadlineAt), { includeTime: true })
                      : "متوقف / ثبت‌نشده"}
                  </span>
                </p>
                <p>
                  پایان مدت رسیدگی:{" "}
                  <span className="tabular-nums font-medium text-ink">
                    {c.handlingExpiresAt
                      ? formatJalaliDateTime(new Date(c.handlingExpiresAt), { includeTime: true })
                      : c.status === "APPROVED"
                      ? "منتظر انتخاب مدت توسط شما"
                      : "هنوز آغاز نشده"}
                  </span>
                </p>
              </div>
            ) : null}

            {c.revisionNote ? (
              <p className="rounded-xl border border-warning/40 bg-warning-soft/40 px-3 py-2 text-xs text-ink">
                <strong>درخواست اصلاح دفتر:</strong> {c.revisionNote}
              </p>
            ) : null}

            {c.rejectionReason ? (
              <p className="rounded-xl bg-surface-muted px-3 py-2 text-xs text-ink-muted">
                <strong>دلیل رد دفتر:</strong> {c.rejectionReason}
              </p>
            ) : null}

            {/* Flowchart 2: Post-approval duration selection */}
            {c.status === "APPROVED" ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand-soft/60 p-3 text-xs">
                <span className="font-semibold text-brand-ink">
                  پرونده تأیید شد! مدت رسیدگی را انتخاب کنید:
                </span>
                <select
                  value={durationPickByCase[c.id] ?? "1M"}
                  onChange={(e) =>
                    setDurationPickByCase((prev) => ({
                      ...prev,
                      [c.id]: e.target.value as HandlingDurationCode,
                    }))
                  }
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  {HANDLING_DURATION_CODES.map((code) => (
                    <option key={code} value={code}>
                      {HANDLING_DURATION_LABELS_FA[code]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleSetDuration(c.id)}
                  className="rounded-lg bg-brand px-4 py-1.5 font-semibold text-white"
                >
                  تأیید و شروع شمارش
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {c.status === "NEEDS_REVISION" || c.status === "REJECTED_BY_OFFICE" ? (
                <button
                  type="button"
                  onClick={() => startEdit(c, "RESUBMIT")}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                >
                  اصلاح و ارسال مجدد
                </button>
              ) : null}

              {c.status === "ACTIVE_HANDLING" ? (
                <button
                  type="button"
                  onClick={() => startEdit(c, "VERSION")}
                  className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                >
                  درخواست ویرایش (نسخه جدید)
                </button>
              ) : null}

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

              <button
                type="button"
                onClick={() => openHistory(c.id)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
              >
                نسخه‌ها و مدارک
              </button>

              {canArchive ? (
                <button
                  type="button"
                  onClick={() => handleArchive(c.id)}
                  className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft"
                >
                  بایگانی (حذف نرم)
                </button>
              ) : null}
            </div>

            {editCaseId === c.id ? (
              <div className="space-y-3 rounded-xl border border-border bg-canvas p-4 text-xs">
                <p className="font-bold text-ink">
                  {editMode === "RESUBMIT"
                    ? "اصلاح اطلاعات و ارسال مجدد به دفتر"
                    : "ایجاد نسخه ویرایشی جدید (نسخه تأییدشده قبلی تا بررسی دفتر تغییر نمی‌کند)"}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="عنوان"
                    className="rounded-lg border border-border bg-surface px-3 py-2"
                  />
                  <input
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="قیمت کل (تومان)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 tabular-nums"
                  />
                </div>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="توضیحات"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                />
                <input
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  placeholder="خلاصه تغییرات برای دفتر"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                />
                <FileUploader
                  files={editDocs}
                  onUploaded={(doc) => setEditDocs((prev) => [...prev, doc])}
                  onRemove={(id) => setEditDocs((prev) => prev.filter((d) => d.id !== id))}
                  label="افزودن فایل/مدرک جدید (اختیاری)"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => submitEdit(c.id)}
                    className="rounded-lg bg-brand px-4 py-1.5 font-semibold text-white"
                  >
                    {editMode === "RESUBMIT" ? "ارسال مجدد پرونده" : "ثبت نسخه در انتظار بررسی"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditCaseId(null)}
                    className="rounded-lg border border-border px-3 py-1.5 text-ink-muted"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            ) : null}

            {detailCaseId === c.id ? (
              <div className="space-y-3 rounded-xl border border-border bg-canvas p-4 text-xs">
                <div>
                  <p className="font-bold text-ink">تاریخچه نسخه‌ها ({detailVersions.length})</p>
                  <ul className="mt-1.5 space-y-1">
                    {detailVersions.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-1.5">
                        <span>
                          نسخه {v.versionNumber}
                          {v.isCurrent ? " (جاری)" : ""} — {v.changeSummary ?? "بدون توضیح"}
                          {v.reviewNote ? ` · نظر دفتر: ${v.reviewNote}` : ""}
                        </span>
                        <Badge variant={v.status === "APPROVED" ? "brand" : v.status === "REJECTED" ? "danger" : "warning"}>
                          {VERSION_STATUS_FA[v.status] ?? v.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
                {detailDocs.length > 0 ? (
                  <div>
                    <p className="font-bold text-ink">مدارک و تصاویر ({detailDocs.length})</p>
                    <ul className="mt-1 space-y-1">
                      {detailDocs.map((d) => (
                        <li key={d.documentId}>
                          <a href={d.signedUrl} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                            {d.originalName}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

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
                ) : null}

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

      {visibleCases.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">پرونده‌ای در این بخش وجود ندارد.</p>
        </Card>
      ) : null}
    </div>
  );
}
