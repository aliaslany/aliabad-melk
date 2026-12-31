"use client";

import { useState } from "react";

export function AgencyShareBar({
  shareUrl,
  agencyNameFa,
  publicPhone,
  latitude,
  longitude,
}: {
  shareUrl: string;
  agencyNameFa: string;
  publicPhone: string | null;
  latitude: number | null;
  longitude: number | null;
}) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: agencyNameFa, url: shareUrl });
        return;
      } catch {
        // user canceled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {publicPhone ? (
        <a
          href={`tel:${publicPhone.replace(/\s+/g, "")}`}
          className="rounded-xl border border-brand bg-surface px-4 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"
          dir="ltr"
        >
          تماس: {publicPhone}
        </a>
      ) : null}
      {latitude != null && longitude != null ? (
        <a
          href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latitude))}&mlon=${encodeURIComponent(String(longitude))}#map=16/${encodeURIComponent(String(latitude))}/${encodeURIComponent(String(longitude))}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-medium text-ink hover:border-brand"
        >
          مسیریابی روی نقشه
        </a>
      ) : null}
      <button
        type="button"
        onClick={() => void handleShare()}
        className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-medium text-ink hover:border-brand"
      >
        {copied ? "لینک کپی شد" : "اشتراک‌گذاری صفحه"}
      </button>
    </div>
  );
}
