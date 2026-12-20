"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  HANDLING_DURATION_CODES,
  HANDLING_DURATION_LABELS_FA,
  type HandlingDurationCode,
} from "@/lib/timers";

type Option = { id: string; code?: string; nameFa: string; category?: string; direction?: string };
type AgencyOpt = { id: string; slug: string; nameFa: string; isCentralDefault: boolean };

export function IntakeWizard({
  kind,
  locations,
  dealTypes,
  propertyTypes,
  agencies,
  preselectedSlug,
  isAuthenticated,
}: {
  kind: "PROPERTY_FILE" | "CLIENT_REQUEST";
  locations: Option[];
  dealTypes: Option[];
  propertyTypes: Option[];
  agencies: AgencyOpt[];
  preselectedSlug?: string;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const defaultAgency = useMemo(() => {
    if (preselectedSlug) {
      const found = agencies.find((a) => a.slug === preselectedSlug);
      if (found) return found.id;
    }
    return agencies.find((a) => a.isCentralDefault)?.id ?? agencies[0]?.id ?? "";
  }, [agencies, preselectedSlug]);

  const [dealTypeId, setDealTypeId] = useState(dealTypes[0]?.id ?? "");
  const [propertyTypeId, setPropertyTypeId] = useState(propertyTypes[0]?.id ?? "");
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [areaSqm, setAreaSqm] = useState("");
  const [rooms, setRooms] = useState("");
  const [floorNumber, setFloorNumber] = useState("");
  const [frontageMeters, setFrontageMeters] = useState("");
  const [zoningStatus, setZoningStatus] = useState("");
  const [priceTotalToman, setPriceTotalToman] = useState("");
  const [depositToman, setDepositToman] = useState("");
  const [monthlyRentToman, setMonthlyRentToman] = useState("");
  const [deedStatus, setDeedStatus] = useState("");
  const [exactAddress, setExactAddress] = useState("");
  const [ownerContact, setOwnerContact] = useState("");
  const [description, setDescription] = useState("");
  const [selectedAgencyId, setSelectedAgencyId] = useState(defaultAgency);
  const [selectedDuration, setSelectedDuration] = useState<HandlingDurationCode>("1M");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ trackingCode: string; agencyNameFa: string } | null>(
    null
  );

  const selectedDeal = dealTypes.find((d) => d.id === dealTypeId);
  const selectedProp = propertyTypes.find((p) => p.id === propertyTypeId);
  const isRentDeal = selectedDeal?.code === "RENT" || selectedDeal?.code === "MORTGAGE";
  const isLandLike =
    selectedProp?.category === "LAND" || selectedProp?.category === "AGRICULTURAL";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      const next = kind === "PROPERTY_FILE" ? "/submit/file" : "/submit/request";
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          dealTypeId,
          propertyTypeId,
          locationId,
          title,
          description: description || undefined,
          areaSqm: areaSqm ? Number(areaSqm) : null,
          priceTotalToman: !isRentDeal && priceTotalToman ? Number(priceTotalToman) : null,
          depositToman: isRentDeal && depositToman ? Number(depositToman) : null,
          monthlyRentToman: isRentDeal && monthlyRentToman ? Number(monthlyRentToman) : null,
          deedStatus: deedStatus || null,
          exactAddress: exactAddress || null,
          ownerContact: ownerContact || null,
          payload: isLandLike
            ? { frontageMeters: frontageMeters ? Number(frontageMeters) : null, zoningStatus }
            : { rooms: rooms ? Number(rooms) : null, floorNumber: floorNumber ? Number(floorNumber) : null },
          selectedAgencyId,
          originAgencySlug: preselectedSlug ?? null,
          selectedDuration,
          consentAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت درخواست با خطا مواجه شد.");
        return;
      }
      setSuccess({ trackingCode: data.trackingCode, agencyNameFa: data.agencyNameFa });
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="rounded-2xl border border-brand/30 bg-brand-soft p-6 text-center">
        <h2 className="text-xl font-bold text-brand-ink">درخواست با موفقیت ثبت شد</h2>
        <p className="mt-2 text-sm text-brand-ink">
          کد پیگیری:{" "}
          <span className="font-mono text-base font-bold">{success.trackingCode}</span>
        </p>
        <p className="mt-2 text-xs leading-6 text-ink-muted">
          پرونده صرفاً به دفتر «{success.agencyNameFa}» ارسال شد. دفتر ۲۴ ساعت تقویمی فرصت
          پاسخ رسمی دارد و مدت رسیدگی انتخابی شما پس از تأیید رسمی آغاز خواهد شد.
        </p>
        <button
          type="button"
          onClick={() => router.push("/customer")}
          className="mt-5 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
        >
          مشاهده در پنل مشتری
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium text-ink">
          ۱. نوع معامله *
          <select
            value={dealTypeId}
            onChange={(e) => setDealTypeId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
          >
            {dealTypes.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nameFa}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          ۲. نوع ملک *
          <select
            value={propertyTypeId}
            onChange={(e) => setPropertyTypeId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
          >
            {propertyTypes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nameFa}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          ۳. موقعیت جغرافیایی *
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nameFa}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium text-ink">
        ۴. عنوان خلاصه پرونده *
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "PROPERTY_FILE" ? "مثلاً: آپارتمان ۱۲۰ متری نوساز" : "مثلاً: خرید زمین مسکونی اطراف شهر"}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium text-ink">
          ۵. متراژ (متر مربع)
          <input
            type="number"
            min={1}
            value={areaSqm}
            onChange={(e) => setAreaSqm(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
          />
        </label>

        {isLandLike ? (
          <>
            <label className="block text-sm font-medium text-ink">
              بر زمین (متر)
              <input
                type="number"
                step="0.1"
                value={frontageMeters}
                onChange={(e) => setFrontageMeters(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              وضعیت بافت / کاربری
              <input
                value={zoningStatus}
                onChange={(e) => setZoningStatus(e.target.value)}
                placeholder="داخل بافت / کشاورزی / باغی"
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
              />
            </label>
          </>
        ) : (
          <>
            <label className="block text-sm font-medium text-ink">
              تعداد اتاق خواب
              <input
                type="number"
                min={0}
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              طبقه
              <input
                type="number"
                value={floorNumber}
                onChange={(e) => setFloorNumber(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
              />
            </label>
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {isRentDeal ? (
          <>
            <label className="block text-sm font-medium text-ink">
              ۶. رهن / ودیعه (تومان)
              <input
                type="number"
                min={0}
                value={depositToman}
                onChange={(e) => setDepositToman(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              اجاره ماهانه (تومان)
              <input
                type="number"
                min={0}
                value={monthlyRentToman}
                onChange={(e) => setMonthlyRentToman(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
              />
            </label>
          </>
        ) : (
          <label className="block text-sm font-medium text-ink sm:col-span-2">
            ۶. قیمت یا بودجه کل (تومان)
            <input
              type="number"
              min={0}
              value={priceTotalToman}
              onChange={(e) => setPriceTotalToman(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
            />
          </label>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          ۷. وضعیت سند
          <input
            value={deedStatus}
            onChange={(e) => setDeedStatus(e.target.value)}
            placeholder="تک‌برگ / قولنامه‌ای / مشاع / نسق"
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          ۸. نشانی دقیق (محرمانه و رمزنگاری‌شده)
          <input
            value={exactAddress}
            onChange={(e) => setExactAddress(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
      </div>

      <label className="block text-sm font-medium text-ink">
        ۹. شماره تماس جایگزین / مالک (محرمانه)
        <input
          dir="ltr"
          value={ownerContact}
          onChange={(e) => setOwnerContact(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left text-sm outline-none focus:border-brand"
        />
      </label>

      <label className="block text-sm font-medium text-ink">
        توضیحات تکمیلی
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
        />
      </label>

      <div className="grid gap-4 rounded-2xl border border-border bg-canvas p-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          ۱۱. انتخاب دفتر املاک *
          <select
            value={selectedAgencyId}
            onChange={(e) => setSelectedAgencyId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
          >
            {agencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nameFa}
                {a.isCentralDefault ? " (پیش‌فرض مرکزی)" : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium text-ink">
          ۱۲. مدت رسیدگی انتخابی (تقویم شمسی) *
          <select
            value={selectedDuration}
            onChange={(e) => setSelectedDuration(e.target.value as HandlingDurationCode)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
          >
            {HANDLING_DURATION_CODES.map((code) => (
              <option key={code} value={code}>
                {HANDLING_DURATION_LABELS_FA[code]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex items-start gap-2.5 text-xs leading-6 text-ink-muted">
        <input
          type="checkbox"
          required
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-1"
        />
        <span>
          ۱۰. رضایت دارم اطلاعات این پرونده صرفاً برای بررسی و پیگیری در اختیار دفتر انتخاب‌شده
          قرار گیرد و در سایت عمومی منتشر نشود.
        </span>
      </label>

      {error ? (
        <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
      >
        {!isAuthenticated
          ? "ورود با موبایل و ثبت نهایی"
          : loading
          ? "در حال ثبت..."
          : "ثبت نهایی و ارسال به دفتر انتخاب‌شده"}
      </button>
    </form>
  );
}
