"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

type MatchRow = {
  id: string;
  score: number;
  fileCode: string;
  propertyTitle: string;
  customerName: string;
  customerPhone: string;
};

export function AgencyMatchingClient({ initialMatches }: { initialMatches: MatchRow[] }) {
  const [matches, setMatches] = useState(initialMatches);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function recompute() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/agency/matching", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        setMatches(data.matches);
        setFeedback(`محاسبه انجام شد: ${toPersianDigits(data.matches.length)} تطابق فعال.`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">
          الگوریتم با تلورانس ۱۵٪ روی قیمت و متراژ صرفاً داخل داده‌های همین دفتر اجرا می‌شود.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={recompute}
          className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
        >
          {busy ? "در حال محاسبه..." : "به‌روزرسانی تطبیق‌ها"}
        </button>
      </div>

      {feedback ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-xs text-brand-ink">{feedback}</p> : null}

      <div className="space-y-3">
        {matches.map((m) => (
          <Card key={m.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{m.propertyTitle}</p>
              <p className="text-xs text-ink-muted">
                فایل <span className="font-mono">{m.fileCode}</span> ↔ مشتری: {m.customerName} (
                <span className="font-mono" dir="ltr">{m.customerPhone}</span>)
              </p>
            </div>
            <Badge variant="brand">تطابق {toPersianDigits(m.score)}٪</Badge>
          </Card>
        ))}
        {matches.length === 0 ? (
          <Card><p className="text-sm text-ink-muted">تطابقی ثبت نشده است.</p></Card>
        ) : null}
      </div>
    </div>
  );
}
