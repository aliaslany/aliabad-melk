"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/timers";

type PendingVersion = {
  id: string;
  versionNumber: number;
  changeSummary: string | null;
  snapshotJson: Record<string, unknown>;
};

type CaseRow = {
  id: string;
  trackingCode: string;
  title: string;
  priceTotalToman?: number | null;
  description?: string | null;
  status: string;
  responseDeadlineAt: string | Date | null;
  handlingExpiresAt: string | Date | null;
  operationalAccessRevokedAt: string | Date | null;
  revisionNote?: string | null;
  rejectionReason?: string | null;
  requiresNextAction?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  manualLocationName?: string | null;
  pendingVersion?: PendingVersion | null;
};

type MemberOpt = { memberId: string; fullName: string | null; role: string; isActive: boolean };

const STATUS_FA: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  PENDING_OFFICE_RESPONSE: "در انتظار بررسی",
  NEEDS_REVISION: "نیازمند اصلاح",
  APPROVED: "تأییدشده (منتظر تعیین مدت)",
  ACTIVE_HANDLING: "در حال پیگیری",
  REJECTED_BY_OFFICE: "ردشده",
  NO_RESPONSE: "عدم پاسخ ۲۴ ساعته",
  EXPIRED: "پایان مدت",
  DEAL_CLOSED: "معامله انجام شد",
  CLOSED_BY_CUSTOMER: "خاتمه‌یافته",
  TRANSFERRED: "منتقل‌شده",
  ARCHIVED: "بایگانی‌شده",
};

export function AgencyInboxClient({
  initialCases,
  members,
  rejectionReasonMode,
}: {
  initialCases: CaseRow[];
  members: MemberOpt[];
  rejectionReasonMode: "optional" | "required" | "disabled";
}) {
  const [cases, setCases] = useState(initialCases);
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "VERSIONS" | "ACTIVE" | "FOLLOWUP">("ALL");
  const [actionMode, setActionMode] = useState<{ id: string; kind: "REJECT" | "REQUEST_REVISION" } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [verRejectReasonByVer, setVerRejectReasonByVer] = useState<Record<string, string>>({});
  const [assignMemberByCase, setAssignMemberByCase] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeMembers = members.filter((m) => m.isActive);

  async function refresh() {
    const res = await fetch("/api/v1/agency/inbox");
    const data = await res.json();
    if (data.ok) setCases(data.cases);
  }

  async function respond(caseId: string, decision: "ACCEPT" | "REJECT" | "REQUEST_REVISION") {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/agency/cases/${caseId}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        rejectionReason: decision === "REJECT" && reasonText ? reasonText : undefined,
        revisionNote: decision === "REQUEST_REVISION" && reasonText ? reasonText : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت پاسخ ناموفق بود.");
      return;
    }
    setMessage(
      decision === "ACCEPT"
        ? data.case?.status === "APPROVED"
          ? "پرونده تأیید شد؛ مشتری برای تعیین مدت رسیدگی پیامک دریافت می‌کند."
          : "درخواست تأیید شد و مدت رسیدگی آغاز گردید."
        : decision === "REQUEST_REVISION"
        ? "درخواست اصلاح با توضیح برای مشتری ارسال شد و تایمر ۲۴ ساعته متوقف گردید."
        : "درخواست با ثبت دلیل رد شد."
    );
    setActionMode(null);
    setReasonText("");
    await refresh();
  }

  async function reviewVersion(caseId: string, versionId: string, decision: "APPROVE" | "REJECT") {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/agency/cases/${caseId}/versions/${versionId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        reason: decision === "REJECT" ? verRejectReasonByVer[versionId] : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "بررسی نسخه ناموفق بود.");
      return;
    }
    setMessage(
      decision === "APPROVE"
        ? "نسخه جدید تأیید و جایگزین نسخه قبلی شد."
        : "نسخه جدید رد شد و نسخه قبلی معتبر باقی ماند."
    );
    await refresh();
  }

  async function assign(caseId: string) {
    const toMemberId = assignMemberByCase[caseId] || activeMembers[0]?.memberId;
    if (!toMemberId) return;
    setError(null);
    setMessage(null);
    const res = await fetch("/api/v1/agency/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, toMemberId, reason: "ارجاع از صندوق ورودی" }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ارجاع پرونده ناموفق بود.");
      return;
    }
    setMessage("پرونده با موفقیت ارجاع و در تاریخچه مسئولیت ثبت شد.");
  }

  async function closeDeal(caseId: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/agency/cases/${caseId}/close-deal`, { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "بستن معامله ناموفق بود.");
      return;
    }
    setMessage("وضعیت پرونده به «معامله انجام شد» تغییر یافت.");
    await refresh();
  }

  const filtered = cases.filter((c) => {
    if (c.status === "DRAFT") return false;
    if (filter === "PENDING") return c.status === "PENDING_OFFICE_RESPONSE";
    if (filter === "VERSIONS") return Boolean(c.pendingVersion);
    if (filter === "ACTIVE") return c.status === "ACTIVE_HANDLING" || c.status === "APPROVED";
    if (filter === "FOLLOWUP") return Boolean(c.requiresNextAction);
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 text-xs">
        {[
          { k: "ALL", label: "همه" },
          { k: "PENDING", label: "در انتظار بررسی" },
          { k: "VERSIONS", label: "ویرایش نسخه در انتظار" },
          { k: "ACTIVE", label: "در حال پیگیری" },
          { k: "FOLLOWUP", label: "نیاز به اقدام بعدی" },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setFilter(t.k as typeof filter)}
            className={`rounded-lg px-3 py-1.5 font-medium ${
              filter === t.k ? "bg-brand text-white" : "bg-surface-muted text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {message ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{message}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger">{error}</p> : null}

      {filtered.map((c) => (
        <Card key={c.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{c.title}</p>
              <p className="font-mono text-xs text-ink-muted">
                {c.trackingCode}
                {c.manualLocationName ? ` · مکان پیشنهادی: ${c.manualLocationName}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {c.requiresNextAction ? <Badge variant="warning">نیاز به اقدام بعدی</Badge> : null}
              {c.pendingVersion ? <Badge variant="warning">نسخه {c.pendingVersion.versionNumber} جدید</Badge> : null}
              <Badge variant={c.status === "PENDING_OFFICE_RESPONSE" || c.status === "NEEDS_REVISION" ? "warning" : "brand"}>
                {STATUS_FA[c.status] ?? c.status}
              </Badge>
            </div>
          </div>

          <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
            <p>
              مهلت پاسخ ۲۴ ساعته:{" "}
              <span className="font-medium text-ink tabular-nums">
                {c.responseDeadlineAt
                  ? formatJalaliDateTime(new Date(c.responseDeadlineAt), { includeTime: true })
                  : "—"}
              </span>
            </p>
            {c.handlingExpiresAt ? (
              <p>
                پایان مدت رسیدگی:{" "}
                <span className="font-medium text-ink tabular-nums">
                  {formatJalaliDateTime(new Date(c.handlingExpiresAt), { includeTime: true })}
                </span>
              </p>
            ) : null}
          </div>

          {c.latitude != null && c.longitude != null ? (
            <p className="text-[11px] text-ink-muted tabular-nums" dir="ltr">
              Pin: {c.latitude.toFixed(5)}, {c.longitude.toFixed(5)}
            </p>
          ) : null}

          {/* Pending Version Review (Flowchart 2) */}
          {c.pendingVersion ? (
            <div className="space-y-2 rounded-xl border border-warning/40 bg-warning-soft/30 p-3 text-xs">
              <p className="font-bold text-ink">
                درخواست ویرایش نسخه {c.pendingVersion.versionNumber} —{" "}
                {c.pendingVersion.changeSummary ?? "تغییرات مشتری"}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-surface p-2">
                  <p className="font-semibold text-ink-muted">نسخه فعلی (معتبر)</p>
                  <p>عنوان: {c.title}</p>
                  <p>قیمت: {c.priceTotalToman?.toLocaleString("fa-IR") ?? "—"}</p>
                </div>
                <div className="rounded-lg bg-surface p-2">
                  <p className="font-semibold text-brand-ink">نسخه پیشنهادی</p>
                  <p>عنوان: {String(c.pendingVersion.snapshotJson.title ?? c.title)}</p>
                  <p>
                    قیمت:{" "}
                    {typeof c.pendingVersion.snapshotJson.priceTotalToman === "number"
                      ? c.pendingVersion.snapshotJson.priceTotalToman.toLocaleString("fa-IR")
                      : "—"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => reviewVersion(c.id, c.pendingVersion!.id, "APPROVE")}
                  className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
                >
                  تأیید و جایگزینی نسخه
                </button>
                <input
                  value={verRejectReasonByVer[c.pendingVersion.id] ?? ""}
                  onChange={(e) =>
                    setVerRejectReasonByVer((prev) => ({
                      ...prev,
                      [c.pendingVersion!.id]: e.target.value,
                    }))
                  }
                  placeholder="دلیل رد (الزامی)"
                  className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => reviewVersion(c.id, c.pendingVersion!.id, "REJECT")}
                  className="rounded-lg bg-danger px-3 py-1.5 font-semibold text-white"
                >
                  رد نسخه جدید
                </button>
              </div>
            </div>
          ) : null}

          {c.status === "PENDING_OFFICE_RESPONSE" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => respond(c.id, "ACCEPT")}
                  className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  تأیید رسمی پرونده
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMode({ id: c.id, kind: "REQUEST_REVISION" });
                    setReasonText("");
                  }}
                  className="rounded-lg border border-warning px-4 py-1.5 text-xs font-semibold text-warning hover:bg-warning-soft/50"
                >
                  درخواست اصلاح
                </button>
                <button
                  type="button"
                  onClick={() =>
                    rejectionReasonMode === "disabled"
                      ? respond(c.id, "REJECT")
                      : (setActionMode({ id: c.id, kind: "REJECT" }), setReasonText(""))
                  }
                  className="rounded-lg border border-danger/40 px-4 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft"
                >
                  رد رسمی
                </button>
              </div>
              {actionMode && actionMode.id === c.id ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-3">
                  <input
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                    placeholder={
                      actionMode.kind === "REQUEST_REVISION"
                        ? "موارد نیازمند اصلاح را دقیق بنویسید (الزامی)"
                        : rejectionReasonMode === "required"
                        ? "دلیل رد درخواست (الزامی)"
                        : "دلیل رد درخواست (اختیاری)"
                    }
                    className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => respond(c.id, actionMode.kind)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                      actionMode.kind === "REQUEST_REVISION" ? "bg-warning" : "bg-danger"
                    }`}
                  >
                    {actionMode.kind === "REQUEST_REVISION" ? "ارسال درخواست اصلاح" : "تأیید رد"}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {["ACTIVE_HANDLING", "APPROVED"].includes(c.status) && !c.operationalAccessRevokedAt ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {activeMembers.length > 0 ? (
                <>
                  <select
                    value={assignMemberByCase[c.id] ?? activeMembers[0]?.memberId ?? ""}
                    onChange={(e) =>
                      setAssignMemberByCase((prev) => ({ ...prev, [c.id]: e.target.value }))
                    }
                    className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.memberId} value={m.memberId}>
                        {m.fullName ?? "کاربر"} ({m.role === "AGENCY_MANAGER" ? "باقی ماندن نزد مدیر" : "ارجاع به مشاور"})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => assign(c.id)}
                    className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                  >
                    تخصیص / نگهداری مسئولیت
                  </button>
                </>
              ) : null}
              {c.status === "ACTIVE_HANDLING" ? (
                <button
                  type="button"
                  onClick={() => closeDeal(c.id)}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                >
                  ثبت معامله موفق
                </button>
              ) : null}
            </div>
          ) : null}
        </Card>
      ))}

      {filtered.length === 0 ? (
        <Card><p className="text-sm text-ink-muted">پرونده‌ای در این بخش نیست.</p></Card>
      ) : null}
    </div>
  );
}
