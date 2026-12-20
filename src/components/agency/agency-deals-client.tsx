"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatToman } from "@/lib/persian";

type TxRow = { id: string; dealAmountToman: number; notes: string | null; status: string };
type CommRow = { id: string; kind: string; amountToman: number; status: string };
type ExpRow = { id: string; category: string; amountToman: number; description: string | null };

export function AgencyDealsClient({
  initialTransactions,
  initialCommissions,
  initialExpenses,
}: {
  initialTransactions: TxRow[];
  initialCommissions: CommRow[];
  initialExpenses: ExpRow[];
}) {
  const [txs, setTxs] = useState(initialTransactions);
  const [comms, setComms] = useState(initialCommissions);
  const [exps, setExps] = useState(initialExpenses);
  const [dealAmount, setDealAmount] = useState("");
  const [dealNotes, setDealNotes] = useState("");
  const [expCategory, setExpCategory] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/agency/finance");
    const data = await res.json();
    if (data.ok) {
      setTxs(data.transactions);
      setComms(data.commissions);
      setExps(data.expenses);
    }
  }

  async function submitTx(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/agency/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "transaction",
        data: {
          dealAmountToman: Number(dealAmount),
          contractDate: new Date().toISOString(),
          notes: dealNotes || null,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت معامله ناموفق بود.");
      return;
    }
    setFeedback("معامله ثبت شد.");
    setDealAmount("");
    setDealNotes("");
    await refresh();
  }

  async function submitExp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/agency/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "expense",
        data: {
          category: expCategory,
          amountToman: Number(expAmount),
          spentAt: new Date().toISOString(),
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت هزینه ناموفق بود.");
      return;
    }
    setFeedback("هزینه دفتر ثبت شد.");
    setExpCategory("");
    setExpAmount("");
    await refresh();
  }

  return (
    <div className="space-y-6">
      {feedback ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-xs text-brand-ink">{feedback}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">{error}</p> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h3 className="text-base font-bold text-ink">ثبت معامله جدید</h3>
          <form onSubmit={submitTx} className="mt-3 space-y-3">
            <input
              required
              type="number"
              min={1}
              value={dealAmount}
              onChange={(e) => setDealAmount(e.target.value)}
              placeholder="مبلغ معامله (تومان)"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
            />
            <input
              value={dealNotes}
              onChange={(e) => setDealNotes(e.target.value)}
              placeholder="توضیح کوتاه معامله"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white">
              ثبت معامله
            </button>
          </form>
        </Card>

        <Card>
          <h3 className="text-base font-bold text-ink">ثبت هزینه دفتر</h3>
          <form onSubmit={submitExp} className="mt-3 space-y-3">
            <input
              required
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              placeholder="دسته هزینه (تبلیغات، اجاره، ...)"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min={1}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="مبلغ (تومان)"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
            />
            <button type="submit" className="rounded-xl border border-brand px-4 py-2 text-xs font-semibold text-brand">
              ثبت هزینه
            </button>
          </form>
        </Card>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">معاملات ثبت‌شده ({txs.length})</h3>
          <Badge variant="warning">حق‌الزحمه معرفی مرکزی: غیرفعال تا تعیین نرخ</Badge>
        </div>
        {txs.map((t) => (
          <Card key={t.id} className="flex items-center justify-between">
            <p className="text-sm text-ink">{t.notes ?? "معامله"}</p>
            <p className="font-bold text-brand tabular-nums">
              {formatToman(t.dealAmountToman, { compact: true })}
            </p>
          </Card>
        ))}
        <p className="text-xs text-ink-muted">
          کمیسیون‌های ثبت‌شده: {comms.length} · هزینه‌های ثبت‌شده: {exps.length}
        </p>
      </div>
    </div>
  );
}
