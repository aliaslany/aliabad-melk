"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";

export function ProfileGate({
  initialFirstName,
  initialLastName,
  onCompleted,
}: {
  initialFirstName?: string | null;
  initialLastName?: string | null;
  onCompleted: (profile: { firstName: string; lastName: string; fullName: string }) => void;
}) {
  const [firstName, setFirstName] = useState(initialFirstName ?? "");
  const [lastName, setLastName] = useState(initialLastName ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت مشخصات ناموفق بود.");
        return;
      }
      onCompleted({
        firstName: data.user.firstName,
        lastName: data.user.lastName,
        fullName: data.user.fullName,
      });
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="mx-auto max-w-md space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">تکمیل اطلاعات پایه حساب کاربری</h2>
        <p className="mt-1 text-xs leading-6 text-ink-muted">
          پیش از ثبت فایل یا درخواست ملکی، لطفاً نام و نام خانوادگی خود را تکمیل کنید تا در
          پروفایل اصلی شما ذخیره شود.
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block text-sm font-medium text-ink">
          نام *
          <input
            required
            minLength={2}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          نام خانوادگی *
          <input
            required
            minLength={2}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
          />
        </label>
        {error ? (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
        ) : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
        >
          {loading ? "در حال ذخیره..." : "ذخیره و ادامه"}
        </button>
      </form>
    </Card>
  );
}
