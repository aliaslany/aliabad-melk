"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toPersianDigits } from "@/lib/persian";
import { estimateSmsSegments } from "@/modules/sms/provider";

type ListingOpt = { id: string; fileCode: string; propertyTitle: string };
type CustomerOpt = { id: string; fullName: string; phone: string; smsOptOut: boolean };
type BatchRow = {
  id: string;
  messageText: string;
  recipientCount: number;
  estimatedSegments: number;
  status: string;
};

export function AgencySmsClient({
  listings,
  customers,
  initialBatches,
}: {
  listings: ListingOpt[];
  customers: CustomerOpt[];
  initialBatches: BatchRow[];
}) {
  const [batches, setBatches] = useState(initialBatches);
  const [selectedListings, setSelectedListings] = useState<string[]>([]);
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [onlyAllowed, setOnlyAllowed] = useState(true);
  const [messageText, setMessageText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleCustomers = onlyAllowed
    ? customers.filter((c) => !c.smsOptOut)
    : customers;
  const segments = estimateSmsSegments(messageText);

  function toggleItem(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/agency/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingIds: selectedListings,
          customerIds: selectedCustomers,
          messageText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ارسال پیامک ناموفق بود.");
        return;
      }
      setFeedback(
        `ارسال ثبت شد — ارسال‌شده: ${toPersianDigits(data.sentCount)}، لغو‌شده: ${toPersianDigits(
          data.skippedOptOut
        )}، تکراری: ${toPersianDigits(data.skippedDup)}، خطا: ${toPersianDigits(data.failedCount)}`
      );
      const histRes = await fetch("/api/v1/agency/sms");
      const histData = await histRes.json();
      if (histData.ok) setBatches(histData.batches);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-base font-bold text-ink">ارسال تکی / گروهی فایل به مشتریان دفتر</h3>
        <form onSubmit={handleSend} className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-ink">۱. انتخاب فایل‌ها ({toPersianDigits(selectedListings.length)})</p>
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-canvas p-3">
                {listings.map((l) => (
                  <label key={l.id} className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={selectedListings.includes(l.id)}
                      onChange={() => toggleItem(selectedListings, l.id, setSelectedListings)}
                    />
                    <span className="font-mono text-ink-muted">{l.fileCode}</span>
                    <span>{l.propertyTitle}</span>
                  </label>
                ))}
                {listings.length === 0 ? (
                  <p className="text-xs text-ink-muted">ابتدا فایلی ثبت کنید.</p>
                ) : null}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink">
                  ۲. انتخاب مشتریان ({toPersianDigits(selectedCustomers.length)})
                </p>
                <label className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                  <input
                    type="checkbox"
                    checked={onlyAllowed}
                    onChange={(e) => setOnlyAllowed(e.target.checked)}
                  />
                  فقط مجاز (بدون لغو پیامک)
                </label>
              </div>
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-canvas p-3">
                {visibleCustomers.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={selectedCustomers.includes(c.id)}
                      onChange={() => toggleItem(selectedCustomers, c.id, setSelectedCustomers)}
                    />
                    <span>{c.fullName}</span>
                    <span className="font-mono text-ink-muted" dir="ltr">{c.phone}</span>
                  </label>
                ))}
                {visibleCustomers.length === 0 ? (
                  <p className="text-xs text-ink-muted">مشتری واجد شرایط یافت نشد.</p>
                ) : null}
              </div>
            </div>
          </div>

          <label className="block text-xs font-semibold text-ink">
            ۳. متن پیامک (تعداد بخش تخمینی: {toPersianDigits(segments)})
            <textarea
              required
              rows={3}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="مثال: فایل آپارتمان جدید مطابق درخواست شما در دفتر موجود شد. جهت هماهنگی بازدید تماس بگیرید."
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>

          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> : null}
          {feedback ? <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{feedback}</p> : null}

          <button
            type="submit"
            disabled={busy || selectedListings.length === 0 || selectedCustomers.length === 0}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy
              ? "در حال ارسال..."
              : `ارسال پیامک به ${toPersianDigits(selectedCustomers.length)} مشتری`}
          </button>
        </form>
      </Card>

      <h3 className="text-base font-bold text-ink">تاریخچه ارسال‌های دفتر</h3>
      <div className="space-y-3">
        {batches.map((b) => (
          <Card key={b.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink">{b.messageText.slice(0, 90)}</p>
              <Badge variant="brand">{b.status}</Badge>
            </div>
            <p className="text-xs text-ink-muted">
              گیرندگان: {toPersianDigits(b.recipientCount)} · بخش‌های تخمینی:{" "}
              {toPersianDigits(b.estimatedSegments)}
            </p>
          </Card>
        ))}
        {batches.length === 0 ? (
          <Card><p className="text-sm text-ink-muted">هنوز ارسالی ثبت نشده است.</p></Card>
        ) : null}
      </div>
    </div>
  );
}
