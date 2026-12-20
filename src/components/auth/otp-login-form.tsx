"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toPersianDigits } from "@/lib/persian";

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export function OtpLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ارسال کد تأیید ناموفق بود.");
        if (data.retryAfterSeconds) setCooldown(Number(data.retryAfterSeconds));
        return;
      }
      setPhone(data.phone);
      setCooldown(Number(data.cooldownSeconds ?? 60));
      setDevOtpHint(typeof data.devOtp === "string" ? data.devOtp : null);
      setStep("code");
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "کد تأیید نامعتبر است.");
        return;
      }
      const nextPath = sanitizeNextPath(searchParams.get("next"));
      router.push(nextPath ?? data.redirectTo ?? "/customer");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  if (step === "phone") {
    return (
      <form onSubmit={handleRequestOtp} className="mt-6 space-y-4">
        <label className="block text-sm font-medium text-ink">
          شماره تلفن همراه
          <input
            type="tel"
            dir="ltr"
            required
            autoComplete="tel"
            placeholder="0911xxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-left text-sm outline-none transition focus:border-brand"
          />
        </label>
        {error ? (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
        >
          {loading ? "در حال ارسال..." : "ارسال کد تأیید"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
      <p className="text-xs text-ink-muted">
        کد ۶ رقمی به شماره <span className="font-mono font-semibold" dir="ltr">{phone}</span> ارسال شد.
      </p>
      {devOtpHint ? (
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">
          حالت توسعه محلی — کد تست: <span className="font-mono font-bold">{devOtpHint}</span>
        </p>
      ) : null}
      <label className="block text-sm font-medium text-ink">
        کد تأیید ۶ رقمی
        <input
          type="text"
          dir="ltr"
          inputMode="numeric"
          required
          maxLength={6}
          autoComplete="one-time-code"
          placeholder="------"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] outline-none transition focus:border-brand"
        />
      </label>
      {error ? (
        <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
      >
        {loading ? "در حال بررسی..." : "تأیید و ورود"}
      </button>
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <button
          type="button"
          onClick={() => {
            setStep("phone");
            setCode("");
            setError(null);
          }}
          className="hover:text-brand"
        >
          تغییر شماره موبایل
        </button>
        <button
          type="button"
          disabled={cooldown > 0 || loading}
          onClick={handleRequestOtp}
          className="hover:text-brand disabled:opacity-50"
        >
          {cooldown > 0
            ? `ارسال مجدد (${toPersianDigits(cooldown)} ثانیه)`
            : "ارسال مجدد کد"}
        </button>
      </div>
    </form>
  );
}
