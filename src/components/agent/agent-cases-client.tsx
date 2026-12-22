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
  handlingExpiresAt: string | Date | null;
};

export function AgentCasesClient({
  cases,
  currentMemberId,
}: {
  cases: CaseRow[];
  currentMemberId: string;
}) {
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [type, setType] = useState<"CALL" | "NEGOTIATION" | "INTERNAL_NOTE" | "MESSAGE">("CALL");
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [visibleToCustomer, setVisibleToCustomer] = useState(true);
  const [requiresNextAction, setRequiresNextAction] = useState(false);
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function logInteraction(caseId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "interaction",
        data: {
          caseId,
          type,
          summary,
          outcome: outcome || null,
          isVisibleToCustomer: type === "INTERNAL_NOTE" ? false : visibleToCustomer,
          requiresNextAction,
          nextFollowUpAt: requiresNextAction && nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت تعامل ناموفق بود.");
      return;
    }
    setFeedback(
      requiresNextAction
        ? "اقدام ثبت شد و پرونده در صف پیگیری باقی ماند."
        : "اقدام ثبت شد (در انتظار نتیجه معامله یا پایان مدت)."
    );
    setSummary("");
    setOutcome("");
    setRequiresNextAction(false);
    setNextFollowUpAt("");
  }

  async function scheduleVisit(caseId: string) {
    if (!visitDate) return;
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "visit",
        data: {
          caseId,
          memberId: currentMemberId,
          scheduledAt: new Date(visitDate).toISOString(),
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت بازدید ناموفق بود.");
      return;
    }
    setFeedback("بازدید برنامه‌ریزی شد.");
    setVisitDate("");
  }

  return (
    <div className="space-y-3">
      {feedback ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-xs text-brand-ink">{feedback}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">{error}</p> : null}

      {cases.map((c) => (
        <Card key={c.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{c.title}</p>
              <p className="font-mono text-xs text-ink-muted">{c.trackingCode}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="brand">{c.status}</Badge>
              <button
                type="button"
                onClick={() => setActiveCaseId(activeCaseId === c.id ? null : c.id)}
                className="rounded-lg border border-brand px-3 py-1 text-xs font-semibold text-brand"
              >
                ثبت پیگیری / بازدید
              </button>
            </div>
          </div>

          {c.handlingExpiresAt ? (
            <p className="text-xs text-ink-muted">
              پایان مدت رسیدگی:{" "}
              {formatJalaliDateTime(new Date(c.handlingExpiresAt), { includeTime: true })}
            </p>
          ) : null}

          {activeCaseId === c.id ? (
            <div className="space-y-3 rounded-xl border border-border bg-canvas p-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as typeof type)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  <option value="CALL">تماس</option>
                  <option value="NEGOTIATION">مذاکره</option>
                  <option value="MESSAGE">پیام</option>
                  <option value="INTERNAL_NOTE">یادداشت داخلی (محرمانه)</option>
                </select>
                <input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="خلاصه اقدام"
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs sm:col-span-2"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="نتیجه (اختیاری)"
                  className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
                />
                {type !== "INTERNAL_NOTE" ? (
                  <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={visibleToCustomer}
                      onChange={(e) => setVisibleToCustomer(e.target.checked)}
                    />
                    قابل مشاهده برای مشتری
                  </label>
                ) : null}
                <label className="flex items-center gap-1.5 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={requiresNextAction}
                    onChange={(e) => setRequiresNextAction(e.target.checked)}
                  />
                  نیاز به اقدام بعدی؟
                </label>
                {requiresNextAction ? (
                  <input
                    type="datetime-local"
                    value={nextFollowUpAt}
                    onChange={(e) => setNextFollowUpAt(e.target.value)}
                    className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                  />
                ) : null}
                <button
                  type="button"
                  disabled={summary.trim().length < 2}
                  onClick={() => logInteraction(c.id)}
                  className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  ثبت اقدام
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <input
                  type="datetime-local"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={!visitDate}
                  onClick={() => scheduleVisit(c.id)}
                  className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand disabled:opacity-50"
                >
                  ثبت زمان بازدید
                </button>
              </div>
            </div>
          ) : null}
        </Card>
      ))}
      {cases.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">
            هنوز پرونده‌ای توسط مدیر دفتر به شما ارجاع داده نشده است.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
