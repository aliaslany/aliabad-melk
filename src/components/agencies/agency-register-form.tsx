"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AgencyRegisterForm() {
  const router = useRouter();
  const [nameFa, setNameFa] = useState("");
  const [slug, setSlug] = useState("");
  const [managerName, setManagerName] = useState("");
  const [publicPhone, setPublicPhone] = useState("");
  const [publicAddress, setPublicAddress] = useState("");
  const [publicBio, setPublicBio] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/agencies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nameFa,
          slug,
          managerName,
          publicPhone: publicPhone || undefined,
          publicAddress: publicAddress || undefined,
          publicBio: publicBio || undefined,
          licenseNumber: licenseNumber || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401) {
          router.push("/login?next=/agencies/register");
          return;
        }
        setError(data.message ?? "ثبت درخواست با خطا مواجه شد.");
        return;
      }
      setSuccess(
        `درخواست ثبت دفتر «${data.agency.nameFa}» با موفقیت ارسال شد و در انتظار تأیید مدیریت مرکزی است.`
      );
      setNameFa("");
      setSlug("");
      setManagerName("");
      setPublicPhone("");
      setPublicAddress("");
      setPublicBio("");
      setLicenseNumber("");
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          نام فارسی دفتر املاک *
          <input
            required
            value={nameFa}
            onChange={(e) => setNameFa(e.target.value)}
            placeholder="مثلاً: املاک آرمان"
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          شناسه لینک اختصاصی (انگلیسی) *
          <input
            required
            dir="ltr"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="arman-amlak"
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left font-mono text-sm outline-none focus:border-brand"
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          نام و نام خانوادگی مدیر دفتر *
          <input
            required
            value={managerName}
            onChange={(e) => setManagerName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          تلفن عمومی دفتر (اختیاری)
          <input
            dir="ltr"
            value={publicPhone}
            onChange={(e) => setPublicPhone(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left text-sm outline-none focus:border-brand"
          />
        </label>
      </div>

      <label className="block text-sm font-medium text-ink">
        شماره جواز کسب / پروانه تخصصی (محرمانه و رمزنگاری‌شده)
        <input
          dir="ltr"
          value={licenseNumber}
          onChange={(e) => setLicenseNumber(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left font-mono text-sm outline-none focus:border-brand"
        />
      </label>

      <label className="block text-sm font-medium text-ink">
        نشانی عمومی دفتر (اختیاری)
        <input
          value={publicAddress}
          onChange={(e) => setPublicAddress(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
        />
      </label>

      <label className="block text-sm font-medium text-ink">
        معرفی کوتاه جهت نمایش در فهرست دفاتر تأییدشده
        <textarea
          rows={3}
          value={publicBio}
          onChange={(e) => setPublicBio(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
        />
      </label>

      {error ? (
        <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      ) : null}
      {success ? (
        <p className="rounded-xl bg-brand-soft px-3 py-2 text-xs text-brand-ink">{success}</p>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
      >
        {loading ? "در حال ثبت..." : "ثبت درخواست عضویت دفتر"}
      </button>
    </form>
  );
}
