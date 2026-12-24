"use client";

import Link from "next/link";
import { useRef, useState } from "react";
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
  areaSqm?: number | null;
  priceTotalToman?: number | null;
  depositToman?: number | null;
  monthlyRentToman?: number | null;
  status: string;
  rejectionReason: string | null;
  revisionNote?: string | null;
  responseDeadlineAt: string | Date | null;
  handlingStartedAt: string | Date | null;
  handlingExpiresAt: string | Date | null;
  operationalAccessRevokedAt?: string | Date | null;
  selectedDuration: string | null;
};

const DIRECT_ATTACH_ALLOWED_STATUSES = new Set([
  "PENDING_OFFICE_RESPONSE",
  "NEEDS_REVISION",
  "APPROVED",
  "ACTIVE_HANDLING",
]);

function canEditAttachments(c: CustomerCaseRow): boolean {
  return !c.operationalAccessRevokedAt && DIRECT_ATTACH_ALLOWED_STATUSES.has(c.status);
}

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

type ReviewActionItem = {
  id: string;
  actionType: string;
  fromStatus: string | null;
  toStatus: string | null;
  reason: string | null;
  actorRole: string | null;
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

const ACTION_FA: Record<string, string> = {
  SUBMIT: "ثبت نهایی",
  ACCEPT: "تأیید دفتر",
  REJECT: "رد دفتر",
  REQUEST_REVISION: "درخواست اصلاح",
  RESUBMIT: "ارسال مجدد اصلاحات",
  VERSION_SUBMITTED: "ثبت نسخه ویرایشی",
  APPROVE_VERSION: "تأیید نسخه جدید",
  REJECT_VERSION: "رد نسخه جدید",
  SET_DURATION: "تعیین مدت رسیدگی",
  ARCHIVE: "بایگانی نرم",
  SLA_EXPIRED: "انقضای مهلت ۲۴ ساعته",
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

  const [durationPickByCase, setDurationPickByCase] = useState<Record<string, HandlingDurationCode>>({});

  // Full editable fields for RESUBMIT / VERSION modes
  const [editCaseId, setEditCaseId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<"RESUBMIT" | "VERSION">("VERSION");
  const [editTitle, setEditTitle] = useState("");
  const [editArea, setEditArea] = useState("");
  const [editDeed, setEditDeed] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDeposit, setEditDeposit] = useState("");
  const [editRent, setEditRent] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editDocs, setEditDocs] = useState<UploadedDocItem[]>([]);
  const [editLoading, setEditLoading] = useState(false);
  const [editLoadError, setEditLoadError] = useState<string | null>(null);
  const editFetchSeq = useRef(0);

  // Version, docs & review history drawer
  const [detailCaseId, setDetailCaseId] = useState<string | null>(null);
  const [detailVersions, setDetailVersions] = useState<VersionItem[]>([]);
  const [detailActions, setDetailActions] = useState<ReviewActionItem[]>([]);
  const [detailDocs, setDetailDocs] = useState<Array<{ documentId: string; originalName: string; signedUrl: string }>>([]);
  const [replacingDoc, setReplacingDoc] = useState<{ caseId: string; docId: string } | null>(null);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/customer/cases");
    const data = await res.json();
    if (data.ok) setCases(data.cases);
  }

  async function openHistory(caseId: string, forceOpen = false) {
    if (!forceOpen && detailCaseId === caseId) {
      setDetailCaseId(null);
      setReplacingDoc(null);
      return;
    }
    if (detailCaseId !== caseId) {
      setReplacingDoc(null);
    }
    const res = await fetch(`/api/v1/customer/cases/${caseId}`);
    const data = await res.json();
    if (data.ok) {
      setDetailCaseId(caseId);
      setDetailVersions(data.versions ?? []);
      setDetailActions(data.reviewActions ?? []);
      setDetailDocs(data.documents ?? []);
    }
  }

  async function handleAttachDirect(caseId: string, doc: UploadedDocItem) {
    setError(null);
    setMessage(null);
    const activeReplaceDocId = replacingDoc?.caseId === caseId ? replacingDoc.docId : null;
    const body = activeReplaceDocId
      ? { replaceDocumentId: activeReplaceDocId, replacementDocumentId: doc.id, addDocumentIds: [] }
      : { addDocumentIds: [doc.id] };
    const res = await fetch(`/api/v1/customer/cases/${caseId}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت فایل ناموفق بود.");
      return;
    }
    setMessage(activeReplaceDocId ? "فایل جایگزین شد." : "فایل جدید به پرونده ضمیمه شد.");
    setReplacingDoc(null);
    await openHistory(caseId, true);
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

  async function startEdit(c: CustomerCaseRow, mode: "RESUBMIT" | "VERSION") {
    const reqSeq = ++editFetchSeq.current;
    setEditCaseId(c.id);
    setEditMode(mode);
    setEditLoading(true);
    setEditLoadError(null);
    setEditTitle(c.title);
    setEditArea(c.areaSqm != null ? String(c.areaSqm) : "");
    setEditPrice(c.priceTotalToman != null ? String(c.priceTotalToman) : "");
    setEditDeposit(c.depositToman != null ? String(c.depositToman) : "");
    setEditRent(c.monthlyRentToman != null ? String(c.monthlyRentToman) : "");
    setEditDesc(c.description ?? "");
    setEditDeed("");
    setEditSummary("");
    setEditDocs([]);
    try {
      // Hydrate deedStatus and latest values before enabling submission
      const res = await fetch(`/api/v1/customer/cases/${c.id}`);
      const data = await res.json();
      if (editFetchSeq.current !== reqSeq) return;
      if (!res.ok || !data.ok || !data.case) {
        setEditLoadError("بارگذاری اطلاعات پرونده ناموفق بود؛ لطفاً دوباره تلاش کنید.");
        return;
      }
      setEditTitle(data.case.title ?? c.title);
      setEditDeed(data.case.deedStatus ?? "");
      setEditArea(data.case.areaSqm != null ? String(data.case.areaSqm) : "");
      setEditPrice(data.case.priceTotalToman != null ? String(data.case.priceTotalToman) : "");
      setEditDeposit(data.case.depositToman != null ? String(data.case.depositToman) : "");
      setEditRent(data.case.monthlyRentToman != null ? String(data.case.monthlyRentToman) : "");
      setEditDesc(data.case.description ?? "");
    } catch {
      if (editFetchSeq.current === reqSeq) {
        setEditLoadError("خطا در دریافت اطلاعات پرونده؛ لطفاً دوباره تلاش کنید.");
      }
    } finally {
      if (editFetchSeq.current === reqSeq) {
        setEditLoading(false);
      }
    }
  }

  async function submitEdit(caseId: string) {
    if (editLoading || editLoadError) return;
    setError(null);
    setMessage(null);
    const url =
      editMode === "RESUBMIT"
        ? `/api/v1/customer/cases/${caseId}/resubmit`
        : `/api/v1/customer/cases/${caseId}/versions`;
    const commonFields = {
      title: editTitle,
      areaSqm: editArea ? Number(editArea) : null,
      deedStatus: editDeed.trim() || null,
      priceTotalToman: editPrice ? Number(editPrice) : null,
      depositToman: editDeposit ? Number(editDeposit) : null,
      monthlyRentToman: editRent ? Number(editRent) : null,
      description: editDesc || null,
    };
    const body =
      editMode === "RESUBMIT"
        ? {
            ...commonFields,
            documentIds: editDocs.map((d) => d.id),
            note: editSummary || undefined,
          }
        : {
            ...commonFields,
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
        <Link
          href="/submit"
          className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          + ثبت فایل یا درخواست جدید
        </Link>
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
              {c.status === "DRAFT" ? (
                <Link
                  href={`/submit?draft=${encodeURIComponent(c.id)}`}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                >
                  ادامه تکمیل پیش‌نویس
                </Link>
              ) : null}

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
                نسخه‌ها، مدارک و تاریخچه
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
                {editLoading ? (
                  <p className="rounded-lg bg-surface px-3 py-2 text-ink-muted">
                    در حال بارگذاری اطلاعات کامل پرونده (از جمله وضعیت سند)...
                  </p>
                ) : null}
                {editLoadError ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-3 py-2 text-danger">
                    <span>{editLoadError}</span>
                    <button
                      type="button"
                      onClick={() => startEdit(c, editMode)}
                      className="rounded border border-danger/40 px-2.5 py-1 font-medium hover:bg-surface"
                    >
                      تلاش مجدد
                    </button>
                  </div>
                ) : null}
                <fieldset disabled={editLoading || Boolean(editLoadError)} className="space-y-3 disabled:opacity-60">
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="عنوان"
                    className="rounded-lg border border-border bg-surface px-3 py-2"
                  />
                  <input
                    type="number"
                    value={editArea}
                    onChange={(e) => setEditArea(e.target.value)}
                    placeholder="متراژ (متر مربع)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 tabular-nums"
                  />
                  <input
                    value={editDeed}
                    onChange={(e) => setEditDeed(e.target.value)}
                    placeholder="وضعیت سند"
                    className="rounded-lg border border-border bg-surface px-3 py-2"
                  />
                  <input
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="قیمت کل (تومان)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 tabular-nums"
                  />
                  <input
                    type="number"
                    value={editDeposit}
                    onChange={(e) => setEditDeposit(e.target.value)}
                    placeholder="رهن / ودیعه (تومان)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 tabular-nums"
                  />
                  <input
                    type="number"
                    value={editRent}
                    onChange={(e) => setEditRent(e.target.value)}
                    placeholder="اجاره ماهانه (تومان)"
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
                </fieldset>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={editLoading || Boolean(editLoadError)}
                    onClick={() => submitEdit(c.id)}
                    className="rounded-lg bg-brand px-4 py-1.5 font-semibold text-white disabled:opacity-50"
                  >
                    {editMode === "RESUBMIT" ? "ارسال مجدد پرونده" : "ثبت نسخه در انتظار بررسی"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editFetchSeq.current += 1;
                      setEditCaseId(null);
                      setEditLoading(false);
                      setEditLoadError(null);
                    }}
                    className="rounded-lg border border-border px-3 py-1.5 text-ink-muted"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            ) : null}

            {detailCaseId === c.id ? (
              <div className="space-y-4 rounded-xl border border-border bg-canvas p-4 text-xs">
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

                <div className="space-y-2 border-t border-border pt-3">
                  <p className="font-bold text-ink">مدارک و تصاویر ({detailDocs.length})</p>
                  {detailDocs.length > 0 ? (
                    <ul className="space-y-1">
                      {detailDocs.map((d) => (
                        <li key={d.documentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-1.5">
                          <a href={d.signedUrl} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                            {d.originalName}
                          </a>
                          {canEditAttachments(c) ? (
                            <button
                              type="button"
                              onClick={() =>
                                setReplacingDoc(
                                  replacingDoc?.caseId === c.id && replacingDoc.docId === d.documentId
                                    ? null
                                    : { caseId: c.id, docId: d.documentId }
                                )
                              }
                              className="text-[11px] font-medium text-ink-muted hover:text-brand"
                            >
                              {replacingDoc?.caseId === c.id && replacingDoc.docId === d.documentId
                                ? "لغو جایگزینی"
                                : "جایگزینی فایل"}
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {canEditAttachments(c) ? (
                    <FileUploader
                      files={[]}
                      onUploaded={(doc) => handleAttachDirect(c.id, doc)}
                      label={
                        replacingDoc?.caseId === c.id
                          ? "انتخاب فایل جایگزین"
                          : "افزودن تصویر یا مدرک جدید به پرونده"
                      }
                    />
                  ) : (
                    <p className="text-[11px] text-ink-muted">
                      امکان افزودن یا جایگزینی فایل برای پرونده‌های غیرفعال، منتقل‌شده یا بایگانی‌شده وجود ندارد.
                    </p>
                  )}
                </div>

                {detailActions.length > 0 ? (
                  <div className="border-t border-border pt-3">
                    <p className="font-bold text-ink">تاریخچه تصمیم‌ها و وضعیت ({detailActions.length})</p>
                    <ul className="mt-1.5 space-y-1">
                      {detailActions.map((a) => (
                        <li key={a.id} className="rounded-lg bg-surface px-3 py-1.5">
                          <span className="font-medium text-ink">{ACTION_FA[a.actionType] ?? a.actionType}</span>
                          {a.reason ? <span className="text-ink-muted"> — {a.reason}</span> : null}
                          <span className="mr-2 text-[11px] text-ink-muted tabular-nums">
                            ({formatJalaliDateTime(new Date(a.createdAt), { includeTime: true })})
                          </span>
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
