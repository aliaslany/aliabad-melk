"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/timers";

type CaseRow = {
  id: string;
  trackingCode: string;
  title: string;
  status: string;
  responseDeadlineAt: string | Date;
  handlingExpiresAt: string | Date | null;
  operationalAccessRevokedAt: string | Date | null;
};

type MemberOpt = { memberId: string; fullName: string | null; role: string; isActive: boolean };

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
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [assignMemberByCase, setAssignMemberByCase] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeMembers = members.filter((m) => m.isActive);

  async function refresh() {
    const res = await fetch("/api/v1/agency/inbox");
    const data = await res.json();
    if (data.ok) setCases(data.cases);
  }

  async function respond(caseId: string, decision: "ACCEPT" | "REJECT") {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/agency/cases/${caseId}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        rejectionReason: decision === "REJECT" && reasonText ? reasonText : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت پاسخ ناموفق بود.");
      return;
    }
    setMessage(
      decision === "ACCEPT"
        ? "درخواست تأیید شد و مدت رسیدگی از هم‌اکنون آغاز گردید."
        : "درخواست رد شد."
    );
    setRejectingId(null);
    setReasonText("");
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

  return (
    <div className="space-y-4">
      {message ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{message}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger">{error}</p> : null}

      {cases.map((c) => (
        <Card key={c.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{c.title}</p>
              <p className="font-mono text-xs text-ink-muted">{c.trackingCode}</p>
            </div>
            <Badge variant={c.status === "PENDING_OFFICE_RESPONSE" ? "warning" : "brand"}>
              {c.status}
            </Badge>
          </div>

          <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
            <p>
              مهلت پاسخ ۲۴ ساعته:{" "}
              <span className="font-medium text-ink tabular-nums">
                {formatJalaliDateTime(new Date(c.responseDeadlineAt), { includeTime: true })}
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

          {c.status === "PENDING_OFFICE_RESPONSE" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => respond(c.id, "ACCEPT")}
                  className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  تأیید رسمی (شروع مدت رسیدگی)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    rejectionReasonMode === "disabled"
                      ? respond(c.id, "REJECT")
                      : setRejectingId(rejectingId === c.id ? null : c.id)
                  }
                  className="rounded-lg border border-danger/40 px-4 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft"
                >
                  رد رسمی
                </button>
              </div>
              {rejectingId === c.id ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-3">
                  <input
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                    placeholder={
                      rejectionReasonMode === "required"
                        ? "دلیل رد درخواست (الزامی)"
                        : "دلیل رد درخواست (اختیاری)"
                    }
                    className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => respond(c.id, "REJECT")}
                    className="rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    تأیید رد
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {c.status === "ACTIVE_HANDLING" && !c.operationalAccessRevokedAt ? (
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
                        {m.fullName ?? "کاربر"} ({m.role === "AGENCY_MANAGER" ? "مدیر" : "مشاور"})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => assign(c.id)}
                    className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                  >
                    ارجاع / انتقال مسئولیت
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={() => closeDeal(c.id)}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
              >
                ثبت معامله موفق
              </button>
            </div>
          ) : null}
        </Card>
      ))}

      {cases.length === 0 ? (
        <Card><p className="text-sm text-ink-muted">در حال حاضر پرونده‌ای در صندوق دفتر نیست.</p></Card>
      ) : null}
    </div>
  );
}
