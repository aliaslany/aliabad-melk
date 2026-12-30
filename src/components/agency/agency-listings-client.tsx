"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatToman, toPersianDigits } from "@/lib/persian";

type Option = { id: string; code?: string; nameFa: string };
type PropertyOpt = { id: string; title: string };
type ListingRow = {
  id: string;
  propertyId: string;
  fileCode: string;
  status: string;
  priceTotalToman: number | null;
  depositToman: number | null;
  monthlyRentToman: number | null;
  propertyTitle: string;
  areaSqm: number | null;
  locationNameFa: string;
  propertyTypeNameFa: string;
  dealTypeNameFa: string;
  isPubliclyListed?: boolean;
  publicApprovalStatus?: string;
  publicRejectionReason?: string | null;
  archivedAt: string | Date | null;
};

const STATUS_FA: Record<string, string> = {
  ACTIVE: "فعال",
  NEGOTIATING: "در حال مذاکره",
  VISITED: "بازدیدشده",
  SOLD: "فروخته‌شده",
  RENTED: "اجاره‌رفته",
  EXPIRED: "منقضی‌شده",
  ARCHIVED: "بایگانی‌شده",
  CANCELLED: "لغوشده",
};

export function AgencyListingsClient({
  initialListings,
  existingProperties,
  locations,
  dealTypes,
  propertyTypes,
}: {
  initialListings: ListingRow[];
  existingProperties: PropertyOpt[];
  locations: Option[];
  dealTypes: Option[];
  propertyTypes: Option[];
}) {
  const [rows, setRows] = useState(initialListings);
  const [propertiesList, setPropertiesList] = useState(existingProperties);
  const [mode, setMode] = useState<"new_property" | "existing_property">("new_property");
  const [selectedPropertyId, setSelectedPropertyId] = useState(existingProperties[0]?.id ?? "");
  const [dealTypeId, setDealTypeId] = useState(dealTypes[0]?.id ?? "");
  const [propertyTypeId, setPropertyTypeId] = useState(propertyTypes[0]?.id ?? "");
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [fileCode, setFileCode] = useState("");
  const [areaSqm, setAreaSqm] = useState("");
  const [rooms, setRooms] = useState("");
  const [priceTotalToman, setPriceTotalToman] = useState("");
  const [depositToman, setDepositToman] = useState("");
  const [monthlyRentToman, setMonthlyRentToman] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [exactAddress, setExactAddress] = useState("");
  const [description, setDescription] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedDeal = dealTypes.find((d) => d.id === dealTypeId);
  const isRent = selectedDeal?.code === "RENT" || selectedDeal?.code === "MORTGAGE";

  async function refresh(includeArchived = showArchived) {
    const res = await fetch(`/api/v1/agency/listings?archived=${includeArchived ? "true" : "false"}`);
    const data = await res.json();
    if (data.ok) {
      setRows(data.listings);
      const uniqueProps = new Map<string, string>();
      for (const l of data.listings as ListingRow[]) {
        uniqueProps.set(l.propertyId, l.propertyTitle);
      }
      setPropertiesList(Array.from(uniqueProps.entries()).map(([id, t]) => ({ id, title: t })));
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const payload =
        mode === "existing_property" && selectedPropertyId
          ? {
              propertyId: selectedPropertyId,
              dealTypeId,
              fileCode: fileCode || undefined,
              priceTotalToman: !isRent && priceTotalToman ? Number(priceTotalToman) : null,
              depositToman: isRent && depositToman ? Number(depositToman) : null,
              monthlyRentToman: isRent && monthlyRentToman ? Number(monthlyRentToman) : null,
              description: description || null,
            }
          : {
              dealTypeId,
              fileCode: fileCode || undefined,
              priceTotalToman: !isRent && priceTotalToman ? Number(priceTotalToman) : null,
              depositToman: isRent && depositToman ? Number(depositToman) : null,
              monthlyRentToman: isRent && monthlyRentToman ? Number(monthlyRentToman) : null,
              description: description || null,
              newProperty: {
                propertyTypeId,
                locationId,
                title,
                areaSqm: areaSqm ? Number(areaSqm) : null,
                rooms: rooms ? Number(rooms) : null,
                exactAddress: exactAddress || null,
                owner:
                  ownerName && ownerPhone
                    ? { fullName: ownerName, phone: ownerPhone }
                    : undefined,
              },
            };

      const res = await fetch("/api/v1/agency/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت فایل ناموفق بود.");
        return;
      }
      setFeedback(`فایل با کد ${data.listing.fileCode} ثبت شد.`);
      setTitle("");
      setFileCode("");
      setAreaSqm("");
      setRooms("");
      setPriceTotalToman("");
      setDepositToman("");
      setMonthlyRentToman("");
      setOwnerName("");
      setOwnerPhone("");
      setExactAddress("");
      setDescription("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(id: string, status: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/agency/listings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "تغییر وضعیت ناموفق بود.");
      return;
    }
    setFeedback(`وضعیت فایل به «${STATUS_FA[status] ?? status}» تغییر یافت.`);
    await refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">ثبت فایل جدید</h3>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setMode("new_property")}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                mode === "new_property" ? "bg-brand text-white" : "border border-border text-ink-muted"
              }`}
            >
              ملک جدید + فایل
            </button>
            <button
              type="button"
              disabled={propertiesList.length === 0}
              onClick={() => setMode("existing_property")}
              className={`rounded-lg px-3 py-1.5 font-medium disabled:opacity-40 ${
                mode === "existing_property" ? "bg-brand text-white" : "border border-border text-ink-muted"
              }`}
            >
              فایل جدید روی ملک موجود
            </button>
          </div>
        </div>

        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          {mode === "existing_property" ? (
            <label className="block text-xs font-medium text-ink">
              انتخاب ملک موجود
              <select
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                {propertiesList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-xs font-medium text-ink sm:col-span-2">
                  عنوان ملک *
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثلاً: آپارتمان ۱۱۵ متری خیابان جنگل"
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-ink">
                  نوع ملک *
                  <select
                    value={propertyTypeId}
                    onChange={(e) => setPropertyTypeId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  >
                    {propertyTypes.map((p) => (
                      <option key={p.id} value={p.id}>{p.nameFa}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="block text-xs font-medium text-ink">
                  موقعیت *
                  <select
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.nameFa}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-ink">
                  متراژ (متر)
                  <input
                    type="number"
                    min={1}
                    value={areaSqm}
                    onChange={(e) => setAreaSqm(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-ink">
                  خواب
                  <input
                    type="number"
                    min={0}
                    value={rooms}
                    onChange={(e) => setRooms(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-ink">
                  نشانی دقیق (رمزنگاری)
                  <input
                    value={exactAddress}
                    onChange={(e) => setExactAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-ink">
                  نام مالک (اختیاری)
                  <input
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-ink">
                  موبایل مالک (رمزنگاری‌شده)
                  <input
                    dir="ltr"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
                  />
                </label>
              </div>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-xs font-medium text-ink">
              نوع معامله *
              <select
                value={dealTypeId}
                onChange={(e) => setDealTypeId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                {dealTypes.map((d) => (
                  <option key={d.id} value={d.id}>{d.nameFa}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-ink">
              کد فایل (اختیاری)
              <input
                dir="ltr"
                value={fileCode}
                onChange={(e) => setFileCode(e.target.value)}
                placeholder="خودکار"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-sm"
              />
            </label>
            {isRent ? (
              <>
                <label className="block text-xs font-medium text-ink">
                  رهن (تومان)
                  <input
                    type="number"
                    min={0}
                    value={depositToman}
                    onChange={(e) => setDepositToman(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-ink">
                  اجاره (تومان)
                  <input
                    type="number"
                    min={0}
                    value={monthlyRentToman}
                    onChange={(e) => setMonthlyRentToman(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
                  />
                </label>
              </>
            ) : (
              <label className="block text-xs font-medium text-ink sm:col-span-2">
                قیمت کل (تومان)
                <input
                  type="number"
                  min={0}
                  value={priceTotalToman}
                  onChange={(e) => setPriceTotalToman(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
                />
              </label>
            )}
          </div>

          <label className="block text-xs font-medium text-ink">
            توضیحات
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>

          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> : null}
          {feedback ? <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{feedback}</p> : null}

          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? "در حال ذخیره..." : "ثبت فایل در بانک دفتر"}
          </button>
        </form>
      </Card>

      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-ink">فهرست فایل‌ها ({toPersianDigits(rows.length)})</h3>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => {
              const next = e.target.checked;
              setShowArchived(next);
              void refresh(next);
            }}
          />
          نمایش بایگانی‌شده‌ها
        </label>
      </div>

      <div className="space-y-3">
        {rows.map((l) => (
          <Card key={l.id} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold text-ink">{l.propertyTitle}</p>
                <Badge variant="brand">{l.dealTypeNameFa}</Badge>
                <Badge variant="neutral">{l.propertyTypeNameFa}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                کد: <span className="font-mono">{l.fileCode}</span> · {l.locationNameFa}
                {l.areaSqm ? ` · ${toPersianDigits(l.areaSqm)} متر` : ""}
              </p>
              {l.publicApprovalStatus === "REJECTED" && l.publicRejectionReason ? (
                <p className="mt-1 text-[11px] text-danger">
                  علت رد نمایش عمومی: {l.publicRejectionReason}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold text-ink tabular-nums">
                {l.priceTotalToman
                  ? formatToman(l.priceTotalToman, { compact: true })
                  : l.depositToman
                  ? `رهن ${formatToman(l.depositToman, { compact: true })}`
                  : "توافقی"}
              </p>
              <select
                value={l.status}
                onChange={(e) => handleStatusChange(l.id, e.target.value)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
              >
                {Object.entries(STATUS_FA).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
              {l.status === "ACTIVE" && !l.archivedAt ? (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    setFeedback(null);
                    const nextPublic = !(l.isPubliclyListed && l.publicApprovalStatus !== "REJECTED");
                    const res = await fetch(`/api/v1/agency/listings/${l.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ isPubliclyListed: nextPublic }),
                    });
                    const data = await res.json().catch(() => null);
                    if (!res.ok || !data?.ok) {
                      setError(data?.message ?? "تغییر وضعیت نمایش عمومی انجام نشد.");
                      return;
                    }
                    setFeedback(
                      nextPublic
                        ? "درخواست نمایش عمومی فایل برای تأیید هاب مرکزی ارسال شد."
                        : "نمایش عمومی فایل لغو شد."
                    );
                    await refresh();
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    l.publicApprovalStatus === "APPROVED" && l.isPubliclyListed
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : l.publicApprovalStatus === "PENDING_ADMIN"
                      ? "border-warning/50 bg-warning-soft text-ink"
                      : "border-border bg-surface text-ink-muted hover:border-brand"
                  }`}
                >
                  {l.publicApprovalStatus === "APPROVED" && l.isPubliclyListed
                    ? "منتشرشده عمومی (لغو)"
                    : l.publicApprovalStatus === "PENDING_ADMIN"
                    ? "در انتظار تأیید هاب (لغو)"
                    : l.publicApprovalStatus === "REJECTED"
                    ? "ردشده — ارسال مجدد"
                    : "درخواست نمایش عمومی"}
                </button>
              ) : null}
            </div>
          </Card>
        ))}
        {rows.length === 0 ? (
          <Card><p className="text-sm text-ink-muted">فایلی ثبت نشده است.</p></Card>
        ) : null}
      </div>
    </div>
  );
}
