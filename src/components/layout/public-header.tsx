import Link from "next/link";
import { Building2 } from "lucide-react";

const NAV_LINKS = [
  { href: "/agencies", label: "دفاتر تأییدشده" },
  { href: "/submit/file", label: "ثبت فایل ملکی" },
  { href: "/submit/request", label: "ثبت درخواست" },
  { href: "/guide", label: "راهنمای استفاده" },
  { href: "/about", label: "درباره ما" },
  { href: "/contact", label: "تماس با ما" },
];

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
            <Building2 className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold text-ink">علی‌آباد ملک</p>
            <p className="text-[11px] text-ink-muted">از فایل تا معامله</p>
          </div>
        </Link>

        <nav className="hidden items-center gap-5 md:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-ink-muted transition hover:text-brand"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover"
          >
            ورود / ثبت‌نام
          </Link>
        </div>
      </div>
    </header>
  );
}
