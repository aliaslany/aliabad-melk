"use client";

import { Bell } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatJalaliDateTime } from "@/lib/timers";

type NotificationItem = {
  id: string;
  kind: string;
  titleFa: string;
  bodyFa: string;
  readAt: string | null;
  createdAt: string;
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications?limit=20", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok) {
        setItems(data.items ?? []);
        setUnreadCount(typeof data.unreadCount === "number" ? data.unreadCount : 0);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [fetchNotifications]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function markOneRead(id: string) {
    const res = await fetch(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
    if (res.ok) {
      setItems((prev) =>
        prev.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  }

  async function markAllRead() {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/notifications/read-all", { method: "POST" });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })));
        setUnreadCount(0);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="اعلان‌ها"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchNotifications();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted transition hover:border-brand hover:text-brand"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute left-0 top-11 z-40 w-80 max-w-[90vw] overflow-hidden rounded-2xl border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-xs font-bold text-ink">اعلان‌های اخیر</p>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void markAllRead()}
                className="text-[11px] font-medium text-brand hover:underline disabled:opacity-50"
              >
                خواندن همه
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-ink-muted">
                اعلانی ثبت نشده است.
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.readAt) void markOneRead(n.id);
                  }}
                  className={`block w-full px-4 py-3 text-right transition hover:bg-canvas ${
                    !n.readAt ? "bg-brand-soft/40" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-ink">{n.titleFa}</p>
                    {!n.readAt ? (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" />
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-ink-muted">{n.bodyFa}</p>
                  <p className="mt-1 text-[10px] text-ink-muted tabular-nums">
                    {formatJalaliDateTime(new Date(n.createdAt), { includeTime: true })}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
