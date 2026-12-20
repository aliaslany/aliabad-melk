"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type MemberRow = {
  memberId: string;
  phone: string;
  fullName: string | null;
  role: string;
  titleFa: string | null;
  isActive: boolean;
};

export function AgencyAgentsClient({ initialMembers }: { initialMembers: MemberRow[] }) {
  const [members, setMembers] = useState(initialMembers);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [titleFa, setTitleFa] = useState("مشاور فروش");
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [handoverTo, setHandoverTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/agency/agents");
    const data = await res.json();
    if (data.ok) setMembers(data.members);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/agency/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone, titleFa }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "افزودن مشاور ناموفق بود.");
        return;
      }
      setMessage(`مشاور «${data.agent.fullName}» به دفتر اضافه شد.`);
      setFullName("");
      setPhone("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeactivate(memberId: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/agency/agents/${memberId}/deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handoverToMemberId: handoverTo || null,
        reason: "غیرفعال‌سازی از پنل مدیر دفتر",
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "غیرفعال‌سازی ناموفق بود.");
      return;
    }
    setMessage(
      `مشاور غیرفعال شد، نشست‌های فعال او لغو گردید و ${data.handedOverCount ?? 0} پرونده منتقل شد.`
    );
    setDeactivatingId(null);
    setHandoverTo("");
    await refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-base font-bold text-ink">تعریف مشاور جدید</h3>
        <form onSubmit={handleAdd} className="mt-4 grid gap-3 sm:grid-cols-4">
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="نام و نام خانوادگی"
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
          />
          <input
            required
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0911xxxxxxx"
            className="rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
          />
          <input
            value={titleFa}
            onChange={(e) => setTitleFa(e.target.value)}
            placeholder="سمت (مثلاً مشاور فروش)"
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            افزودن مشاور
          </button>
        </form>
      </Card>

      {message ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{message}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger">{error}</p> : null}

      <div className="space-y-3">
        {members.map((m) => (
          <Card key={m.memberId} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">{m.fullName ?? "کاربر"}</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  <span className="font-mono" dir="ltr">{m.phone}</span> · {m.titleFa ?? "—"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={m.role === "AGENCY_MANAGER" ? "brand" : "neutral"}>
                  {m.role === "AGENCY_MANAGER" ? "مدیر دفتر" : "مشاور"}
                </Badge>
                <Badge variant={m.isActive ? "brand" : "danger"}>
                  {m.isActive ? "فعال" : "غیرفعال"}
                </Badge>
                {m.role === "AGENT" && m.isActive ? (
                  <button
                    type="button"
                    onClick={() => setDeactivatingId(deactivatingId === m.memberId ? null : m.memberId)}
                    className="rounded-lg border border-danger/40 px-2.5 py-1 text-xs text-danger hover:bg-danger-soft"
                  >
                    غیرفعال‌سازی و تحویل پرونده‌ها
                  </button>
                ) : null}
              </div>
            </div>

            {deactivatingId === m.memberId ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-3">
                <select
                  value={handoverTo}
                  onChange={(e) => setHandoverTo(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  <option value="">لغو تخصیص بدون انتقال</option>
                  {members
                    .filter((other) => other.isActive && other.memberId !== m.memberId)
                    .map((other) => (
                      <option key={other.memberId} value={other.memberId}>
                        انتقال به: {other.fullName ?? other.phone}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleDeactivate(m.memberId)}
                  className="rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white"
                >
                  تأیید غیرفعال‌سازی
                </button>
              </div>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
