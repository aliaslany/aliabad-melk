"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatToman, toPersianDigits } from "@/lib/persian";

export type AdminAgencyRow = {
  id: string;
  slug: string;
  nameFa: string;
  managerName: string | null;
  status: string;
  isCentralDefault: boolean;
  isPublishedPublicly: boolean;
  publicPhone: string | null;
  hasLicenseOnFile: boolean;
};

export type PendingPublicListingRow = {
  id: string;
  agencyId: string;
  agencyNameFa: string;
  agencySlug: string;
  fileCode: string;
  title: string;
  dealTypeNameFa: string;
  propertyTypeNameFa: string;
  locationNameFa: string;
  areaSqm: number | null;
  priceTotalToman: number | null;
  depositToman: number | null;
  monthlyRentToman: number | null;
  description: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  PENDING_VERIFICATION: "در انتظار بررسی",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
  SUSPENDED: "تعلیق‌شده",
};

export function AdminAgenciesPanel({
  initialAgencies,
  initialPendingListings = [],
}: {
  initialAgencies: AdminAgencyRow[];
  initialPendingListings?: PendingPublicListingRow[];
}) {
  const [rows, setRows] = useState(initialAgencies);
  const [pendingListings, setPendingListings] = useState(initialPendingListings);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [slugDraftById, setSlugDraftById] = useState<Record<string, string>>({});
  const [rejectReasonByListing, setRejectReasonByListing] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function updateAgency(
    id: string,
    payload: { status: string; isPublishedPublicly?: boolean }
  ) {
    setBusyId(id);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/v1/admin/agencies/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "به‌روزرسانی انجام نشد.");
        return;
      }
      setRows((prev) =>
        prev.map((row) =>
          row.id === id
            ? {
                ...row,
                status: data.agency.status,
                isPublishedPublicly: data.agency.isPublishedPublicly,
              }
            : row
        )
      );
      setMessage(`وضعیت دفتر «${data.agency.nameFa}» به‌روزرسانی شد.`);
    } finally {
      setBusyId(null);
    }
  }

  async function changeSlug(id: string) {
    const nextSlug = (slugDraftById[id] ?? "").trim();
    if (nextSlug.length < 3) {
      setError("شناسه جدید باید حداقل ۳ کاراکتر انگلیسی، عدد یا خط تیره باشد.");
      return;
    }
    setBusyId(id);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/v1/admin/agencies/${id}/slug`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: nextSlug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "تغییر شناسه ناموفق بود.");
        return;
      }
      setRows((prev) =>
        prev.map((row) => (row.id === id ? { ...row, slug: data.agency.slug } : row))
      );
      setSlugDraftById((prev) => ({ ...prev, [id]: "" }));
      setMessage(
        `شناسه دفتر «${data.agency.nameFa}» به /agency/${data.agency.slug} تغییر کرد و لینک قبلی به‌طور دائمی ریدایرکت می‌شود.`
      );
    } finally {
      setBusyId(null);
    }
  }

  async function reviewListing(listingId: string, decision: "APPROVE" | "REJECT") {
    setBusyId(listingId);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/v1/admin/public-listings/${listingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reason: decision === "REJECT" ? rejectReasonByListing[listingId] || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت تصمیم ناموفق بود.");
        return;
      }
      setPendingListings((prev) => prev.filter((l) => l.id !== listingId));
      setMessage(
        decision === "APPROVE"
          ? "فایل برای نمایش در صفحه عمومی دفتر تأیید و منتشر شد."
          : "درخواست انتشار عمومی فایل رد شد."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger">{error}</p>
      ) : null}
      {message ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{message}</p>
      ) : null}

      <div className="space-y-4">
        {rows.map((a) => (
          <Card key={a.id} className="space-y-3">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-ink">{a.nameFa}</h2>
                  {a.isCentralDefault ? <Badge variant="brand">پیش‌فرض مرکزی</Badge> : null}
                  <Badge
                    variant={
                      a.status === "APPROVED"
                        ? "brand"
                        : a.status === "PENDING_VERIFICATION"
                        ? "warning"
                        : "danger"
                    }
                  >
                    {STATUS_LABEL[a.status] ?? a.status}
                  </Badge>
                  {a.isPublishedPublicly ? (
                    <Badge variant="neutral">نمایش در دایرکتوری عمومی</Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  لینک: <span className="font-mono">/agency/{a.slug}</span> · مدیر:{" "}
                  {a.managerName ?? "—"} · مدرک جواز: {a.hasLicenseOnFile ? "ثبت‌شده" : "ثبت‌نشده"}
                </p>
              </div>

              {!a.isCentralDefault ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => updateAgency(a.id, { status: "APPROVED", isPublishedPublicly: true })}
                    className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    تأیید و انتشار
                  </button>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() =>
                      updateAgency(a.id, { status: "APPROVED", isPublishedPublicly: false })
                    }
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink hover:border-brand disabled:opacity-50"
                  >
                    تأیید خصوصی
                  </button>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => updateAgency(a.id, { status: "SUSPENDED" })}
                    className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
                  >
                    تعلیق
                  </button>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
              <span className="text-ink-muted">تغییر شناسه (slug):</span>
              <input
                dir="ltr"
                value={slugDraftById[a.id] ?? ""}
                onChange={(e) =>
                  setSlugDraftById((prev) => ({ ...prev, [a.id]: e.target.value }))
                }
                placeholder="new-agency-slug"
                className="w-48 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busyId === a.id}
                onClick={() => void changeSlug(a.id)}
                className="rounded-lg border border-brand px-3 py-1.5 font-medium text-brand hover:bg-brand-soft disabled:opacity-50"
              >
                ثبت تغییر دائمی
              </button>
              <a
                href={`/api/v1/agencies/${encodeURIComponent(a.slug)}/qr?format=svg&size=1024&download=1`}
                className="rounded-lg border border-border px-3 py-1.5 text-ink-muted hover:border-brand hover:text-brand"
              >
                دانلود QR (SVG)
              </a>
            </div>
          </Card>
        ))}
      </div>

      <section className="space-y-3">
        <h3 className="text-base font-bold text-ink">
          فایل‌های در انتظار تأیید نمایش در صفحه عمومی ({toPersianDigits(pendingListings.length)})
        </h3>
        {pendingListings.length === 0 ? (
          <Card>
            <p className="text-xs text-ink-muted">درخواست معلقی وجود ندارد.</p>
          </Card>
        ) : (
          pendingListings.map((l) => (
            <Card key={l.id} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-ink">{l.title}</p>
                    <Badge variant="brand">{l.dealTypeNameFa}</Badge>
                    <Badge variant="neutral">{l.propertyTypeNameFa}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    دفتر: {l.agencyNameFa} · کد: <span className="font-mono">{l.fileCode}</span> ·{" "}
                    {l.locationNameFa}
                    {l.areaSqm ? ` · ${toPersianDigits(l.areaSqm)} متر` : ""}
                  </p>
                </div>
                <p className="text-sm font-bold text-brand tabular-nums">
                  {l.priceTotalToman
                    ? formatToman(l.priceTotalToman, { compact: true })
                    : l.depositToman
                    ? `رهن ${formatToman(l.depositToman, { compact: true })}`
                    : "توافقی"}
                </p>
              </div>
              {l.description ? (
                <p className="text-xs text-ink-muted">{l.description}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void reviewListing(l.id, "APPROVE")}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  تأیید و انتشار عمومی
                </button>
                <input
                  value={rejectReasonByListing[l.id] ?? ""}
                  onChange={(e) =>
                    setRejectReasonByListing((prev) => ({ ...prev, [l.id]: e.target.value }))
                  }
                  placeholder="دلیل رد (اختیاری)"
                  className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void reviewListing(l.id, "REJECT")}
                  className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
                >
                  رد درخواست
                </button>
              </div>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
