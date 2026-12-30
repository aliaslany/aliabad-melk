"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";

type PublicProfile = {
  isPublishedPublicly?: boolean;
  publicPhone: string | null;
  publicAddress: string | null;
  publicBio: string | null;
  publicLogoUrl: string | null;
  publicBannerUrl: string | null;
  workingHoursFa: string | null;
  latitude: number | null;
  longitude: number | null;
  showConsultantsPublicly: boolean;
};

export function AgencySettingsClient({
  agencySlug,
  agencyNameFa,
  siteUrl,
  initialSettings,
  initialProfile,
}: {
  agencySlug: string;
  agencyNameFa: string;
  siteUrl: string;
  initialSettings: {
    customSmsSender: string | null;
    smsSignature: string | null;
    defaultResponseNotifyPhone: string | null;
    preSlaWarningHours: number;
  } | null;
  initialProfile?: PublicProfile | null;
}) {
  const fullReferralUrl = `${siteUrl.replace(/\/+$/, "")}/agency/${agencySlug}`;
  const qrBase = `/api/v1/agencies/${encodeURIComponent(agencySlug)}/qr`;
  const isPublishedPublicly = initialProfile?.isPublishedPublicly ?? false;
  const [copied, setCopied] = useState(false);

  // SMS Settings
  const [customSmsSender, setCustomSmsSender] = useState(initialSettings?.customSmsSender ?? "");
  const [smsSignature, setSmsSignature] = useState(initialSettings?.smsSignature ?? "");
  const [notifyPhone, setNotifyPhone] = useState(
    initialSettings?.defaultResponseNotifyPhone ?? ""
  );
  const [preSlaHours, setPreSlaHours] = useState(initialSettings?.preSlaWarningHours ?? 4);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Virtual Agency Public Profile
  const [publicPhone, setPublicPhone] = useState(initialProfile?.publicPhone ?? "");
  const [publicAddress, setPublicAddress] = useState(initialProfile?.publicAddress ?? "");
  const [publicBio, setPublicBio] = useState(initialProfile?.publicBio ?? "");
  const [workingHoursFa, setWorkingHoursFa] = useState(initialProfile?.workingHoursFa ?? "");
  const [publicLogoUrl, setPublicLogoUrl] = useState(initialProfile?.publicLogoUrl ?? "");
  const [publicBannerUrl, setPublicBannerUrl] = useState(initialProfile?.publicBannerUrl ?? "");
  const [latitude, setLatitude] = useState(
    initialProfile?.latitude != null ? String(initialProfile.latitude) : ""
  );
  const [longitude, setLongitude] = useState(
    initialProfile?.longitude != null ? String(initialProfile.longitude) : ""
  );
  const [showConsultants, setShowConsultants] = useState(
    initialProfile?.showConsultantsPublicly ?? false
  );
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  async function copyLink() {
    await navigator.clipboard.writeText(fullReferralUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/agency/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customSmsSender: customSmsSender || null,
        smsSignature: smsSignature || null,
        defaultResponseNotifyPhone: notifyPhone || null,
        preSlaWarningHours: Number(preSlaHours),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ذخیره تنظیمات ناموفق بود.");
      return;
    }
    setFeedback("تنظیمات دفتر با موفقیت ذخیره شد.");
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    const latNum = latitude.trim() ? Number(latitude) : null;
    const lngNum = longitude.trim() ? Number(longitude) : null;
    if ((latNum !== null && !Number.isFinite(latNum)) || (lngNum !== null && !Number.isFinite(lngNum))) {
      setProfileErr("مختصات عرض و طول جغرافیایی معتبر نیست.");
      return;
    }
    if ((latNum === null) !== (lngNum === null)) {
      setProfileErr("عرض و طول جغرافیایی باید هر دو ثبت یا هر دو خالی باشند.");
      return;
    }
    const res = await fetch("/api/v1/agency/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicPhone: publicPhone || null,
        publicAddress: publicAddress || null,
        publicBio: publicBio || null,
        workingHoursFa: workingHoursFa || null,
        publicLogoUrl: publicLogoUrl || null,
        publicBannerUrl: publicBannerUrl || null,
        latitude: latNum,
        longitude: lngNum,
        showConsultantsPublicly: showConsultants,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setProfileErr(data.message ?? "ذخیره صفحه عمومی ناموفق بود.");
      return;
    }
    setProfileMsg("اطلاعات صفحه مجازی دفتر با موفقیت ذخیره شد.");
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 space-y-2">
            <p className="text-sm font-bold text-ink">
              لینک اختصاصی و کد QR پایدار ({agencyNameFa})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <p
                className="flex-1 rounded-xl bg-canvas px-4 py-2.5 font-mono text-sm text-brand"
                dir="ltr"
              >
                {fullReferralUrl}
              </p>
              <button
                type="button"
                onClick={copyLink}
                className="rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                {copied ? "کپی شد" : "کپی لینک"}
              </button>
              <a
                href={`/agency/${encodeURIComponent(agencySlug)}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-border px-4 py-2.5 text-xs font-medium text-ink hover:border-brand"
              >
                مشاهده صفحه
              </a>
            </div>
            <p className="text-xs text-ink-muted">
              تغییر طراحی، لوگو یا بنر کد QR را از کار نمی‌اندازد. اگر نشانی دفتر تغییر کند، لینک
              قدیمی به‌صورت دائمی به نشانی جدید منتقل می‌شود.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {isPublishedPublicly ? (
                <>
                  <a
                    href={`${qrBase}?format=svg&size=1024&download=1`}
                    className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                  >
                    دانلود QR برداری (SVG — مناسب چاپ)
                  </a>
                  <a
                    href={`${qrBase}?format=png&size=1024&download=1`}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                  >
                    دانلود QR تصویری (PNG)
                  </a>
                </>
              ) : (
                <p className="rounded-lg bg-warning-soft/50 px-3 py-1.5 text-xs text-ink-muted">
                  صفحه عمومی و کد QR پس از انتشار عمومی دفتر توسط هاب مرکزی فعال می‌شود.
                </p>
              )}
            </div>
          </div>
          {isPublishedPublicly ? (
            <div className="flex shrink-0 flex-col items-center rounded-2xl border border-border bg-white p-2.5">
              <img
                src={`${qrBase}?format=svg&size=256`}
                alt={`QR ${agencyNameFa}`}
                className="h-28 w-28"
              />
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">اطلاعات صفحه مجازی عمومی دفتر</h3>
        <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              تلفن عمومی دفتر
              <input
                dir="ltr"
                value={publicPhone}
                onChange={(e) => setPublicPhone(e.target.value)}
                placeholder="01734xxxxxx"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              ساعات کاری
              <input
                value={workingHoursFa}
                onChange={(e) => setWorkingHoursFa(e.target.value)}
                placeholder="شنبه تا پنج‌شنبه ۹ تا ۱۳ و ۱۶ تا ۲۰"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-ink">
            نشانی عمومی دفتر
            <input
              value={publicAddress}
              onChange={(e) => setPublicAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-ink">
            معرفی و حوزه فعالیت
            <textarea
              rows={3}
              value={publicBio}
              onChange={(e) => setPublicBio(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              نشانی لوگو (URL امن https:// یا /)
              <input
                dir="ltr"
                value={publicLogoUrl}
                onChange={(e) => setPublicLogoUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              نشانی بنر (URL امن https:// یا /)
              <input
                dir="ltr"
                value={publicBannerUrl}
                onChange={(e) => setPublicBannerUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-xs"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              عرض جغرافیایی (Latitude — اختیاری)
              <input
                dir="ltr"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="36.9089"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              طول جغرافیایی (Longitude — اختیاری)
              <input
                dir="ltr"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="54.8689"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-xs"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={showConsultants}
              onChange={(e) => setShowConsultants(e.target.checked)}
            />
            نمایش نام و سمت مشاوران فعال در صفحه عمومی دفتر (بدون افشای شماره تماس خصوصی)
          </label>
          {profileErr ? (
            <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{profileErr}</p>
          ) : null}
          {profileMsg ? (
            <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{profileMsg}</p>
          ) : null}
          <button
            type="submit"
            className="rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            ذخیره صفحه عمومی
          </button>
        </form>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">تنظیمات اطلاع‌رسانی و پیامک دفتر</h3>
        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              شماره موبایل هشدار درخواست جدید
              <input
                dir="ltr"
                value={notifyPhone}
                onChange={(e) => setNotifyPhone(e.target.value)}
                placeholder="0911xxxxxxx"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              هشدار پیش از پایان مهلت ۲۴ ساعته (ساعت مانده)
              <input
                type="number"
                min={1}
                max={23}
                value={preSlaHours}
                onChange={(e) => setPreSlaHours(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">
              خط فرستنده اختصاصی ملی‌پیامک (اختیاری)
              <input
                dir="ltr"
                value={customSmsSender}
                onChange={(e) => setCustomSmsSender(e.target.value)}
                placeholder="پیش‌فرض سامانه"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-left font-mono text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-ink">
              امضای پیامکی دفتر (اختیاری)
              <input
                value={smsSignature}
                onChange={(e) => setSmsSignature(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              />
            </label>
          </div>
          {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> : null}
          {feedback ? <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{feedback}</p> : null}
          <button
            type="submit"
            className="rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            ذخیره تنظیمات
          </button>
        </form>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">خروجی و پشتیبان اطلاعات اختصاصی CRM دفتر</h3>
        <p className="mt-1 text-xs leading-6 text-ink-muted">
          اطلاعات مشتریان، فایل‌ها و پرونده‌های دفتر متعلق به شماست و هر زمان می‌توانید نسخه کامل آن
          را با فرمت CSV (سازگار با Excel فارسی) یا JSON دریافت کنید. تمام خروجی‌ها در Audit Log ثبت
          می‌شوند.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href="/api/v1/agency/export?dataset=customers&format=csv"
            className="rounded-xl border border-brand px-4 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"
          >
            مشتریان (CSV)
          </a>
          <a
            href="/api/v1/agency/export?dataset=listings&format=csv"
            className="rounded-xl border border-brand px-4 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"
          >
            فایل‌های ملکی (CSV)
          </a>
          <a
            href="/api/v1/agency/export?dataset=cases&format=csv"
            className="rounded-xl border border-brand px-4 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"
          >
            پرونده‌های دریافتی (CSV)
          </a>
          <a
            href="/api/v1/agency/export?dataset=all&format=json"
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            بسته کامل CRM (JSON)
          </a>
        </div>
      </Card>
    </div>
  );
}
