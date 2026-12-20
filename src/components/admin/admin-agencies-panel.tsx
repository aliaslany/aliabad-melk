"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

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

const STATUS_LABEL: Record<string, string> = {
  PENDING_VERIFICATION: "در انتظار بررسی",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
  SUSPENDED: "تعلیق‌شده",
};

export function AdminAgenciesPanel({ initialAgencies }: { initialAgencies: AdminAgencyRow[] }) {
  const [rows, setRows] = useState(initialAgencies);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function updateAgency(
    id: string,
    payload: { status: string; isPublishedPublicly?: boolean }
  ) {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/admin/agencies/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMessage(data.message ?? "به‌روزرسانی انجام نشد.");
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

  return (
    <div className="space-y-4">
      {message ? (
        <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm text-brand-ink">{message}</p>
      ) : null}

      {rows.map((a) => (
        <Card key={a.id} className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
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
        </Card>
      ))}
    </div>
  );
}
