"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";

type Option = { id: string; nameFa: string };
type CustomerRow = {
  id: string;
  fullName: string;
  phone: string;
  source: string;
  smsOptOut: boolean;
  maxBudgetToman: number | null;
  followUpStatus: string;
};

const SOURCE_FA: Record<string, string> = {
  WALK_IN: "مراجعه حضوری",
  PHONE: "تماس تلفنی",
  DIVAR: "دیوار",
  INSTAGRAM: "اینستاگرام",
  ALIABAD_MELK_SITE: "سایت علی‌آباد ملک",
  REFERRAL: "معرفی مشتری",
  MESSENGER: "پیام‌رسان",
  OTHER: "سایر",
};

export function AgencyCustomersClient({
  initialCustomers,
  locations,
  dealTypes,
  propertyTypes,
}: {
  initialCustomers: CustomerRow[];
  locations: Option[];
  dealTypes: Option[];
  propertyTypes: Option[];
}) {
  const [rows, setRows] = useState(initialCustomers);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState("WALK_IN");
  const [desiredDealTypeId, setDesiredDealTypeId] = useState("");
  const [desiredPropertyTypeId, setDesiredPropertyTypeId] = useState("");
  const [desiredLocationId, setDesiredLocationId] = useState("");
  const [maxBudgetToman, setMaxBudgetToman] = useState("");
  const [minAreaSqm, setMinAreaSqm] = useState("");
  const [maxAreaSqm, setMaxAreaSqm] = useState("");
  const [smsOptOut, setSmsOptOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/agency/customers");
    const data = await res.json();
    if (data.ok) setRows(data.customers);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/agency/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          source,
          desiredDealTypeId: desiredDealTypeId || null,
          desiredPropertyTypeId: desiredPropertyTypeId || null,
          desiredLocationIds: desiredLocationId ? [desiredLocationId] : [],
          maxBudgetToman: maxBudgetToman ? Number(maxBudgetToman) : null,
          minAreaSqm: minAreaSqm ? Number(minAreaSqm) : null,
          maxAreaSqm: maxAreaSqm ? Number(maxAreaSqm) : null,
          smsOptOut,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت مشتری ناموفق بود.");
        return;
      }
      setFeedback(`مشتری «${data.customer.fullName}» ثبت شد.`);
      setFullName("");
      setPhone("");
      setMaxBudgetToman("");
      setMinAreaSqm("");
      setMaxAreaSqm("");
      setSmsOptOut(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleOptOut(id: string, nextOptOut: boolean) {
    const res = await fetch(`/api/v1/agency/customers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smsOptOut: nextOptOut }),
    });
    if (res.ok) await refresh();
  }

  async function archiveCustomer(id: string) {
    const res = await fetch(`/api/v1/agency/customers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true }),
    });
    if (res.ok) await refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-base font-bold text-ink">ثبت مشتری جدید در بانک دفتر</h3>
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-ink">
              نام و نام خانوادگی *
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              شماره تماس *
              <input
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0911xxxxxxx"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              منبع آشنایی
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                {Object.entries(SOURCE_FA).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-ink">
              نوع تقاضا
              <select
                value={desiredDealTypeId}
                onChange={(e) => setDesiredDealTypeId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                <option value="">نامشخص</option>
                {dealTypes.map((d) => <option key={d.id} value={d.id}>{d.nameFa}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-ink">
              نوع ملک موردنظر
              <select
                value={desiredPropertyTypeId}
                onChange={(e) => setDesiredPropertyTypeId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                <option value="">نامشخص</option>
                {propertyTypes.map((p) => <option key={p.id} value={p.id}>{p.nameFa}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-ink">
              محدوده موردنظر
              <select
                value={desiredLocationId}
                onChange={(e) => setDesiredLocationId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                <option value="">همه مناطق</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.nameFa}</option>)}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-ink">
              حداکثر بودجه (تومان)
              <input
                type="number"
                min={0}
                value={maxBudgetToman}
                onChange={(e) => setMaxBudgetToman(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              حداقل متراژ
              <input
                type="number"
                min={0}
                value={minAreaSqm}
                onChange={(e) => setMinAreaSqm(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              حداکثر متراژ
              <input
                type="number"
                min={0}
                value={maxAreaSqm}
                onChange={(e) => setMaxAreaSqm(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <input type="checkbox" checked={smsOptOut} onChange={(e) => setSmsOptOut(e.target.checked)} />
            عدم دریافت پیامک‌های تبلیغاتی (Opt-Out)
          </label>
          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> : null}
          {feedback ? <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{feedback}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? "در حال ثبت..." : "ثبت مشتری"}
          </button>
        </form>
      </Card>

      <h3 className="text-base font-bold text-ink">مشتریان دفتر ({toPersianDigits(rows.length)})</h3>
      <div className="space-y-3">
        {rows.map((c) => (
          <Card key={c.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-ink">{c.fullName}</p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted" dir="ltr">{c.phone}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{SOURCE_FA[c.source] ?? c.source}</Badge>
              <button
                type="button"
                onClick={() => toggleOptOut(c.id, !c.smsOptOut)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs text-ink hover:border-brand"
              >
                {c.smsOptOut ? "فعال‌سازی پیامک" : "لغو پیامک تبلیغاتی"}
              </button>
              <button
                type="button"
                onClick={() => archiveCustomer(c.id)}
                className="rounded-lg border border-danger/30 px-2.5 py-1 text-xs text-danger hover:bg-danger-soft"
              >
                بایگانی
              </button>
            </div>
          </Card>
        ))}
        {rows.length === 0 ? (
          <Card><p className="text-sm text-ink-muted">هنوز مشتری ثبت نشده است.</p></Card>
        ) : null}
      </div>
    </div>
  );
}
