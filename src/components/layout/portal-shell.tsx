import Link from "next/link";
import { Building2 } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { LogoutButton } from "@/components/auth/logout-button";
import { NotificationBell } from "@/components/layout/notification-bell";

export type PortalNavItem = {
  href: string;
  label: string;
};

export function PortalShell({
  portalTitle,
  roleLabel,
  badgeVariant = "brand",
  navItems,
  children,
}: {
  portalTitle: string;
  roleLabel: string;
  badgeVariant?: "brand" | "neutral" | "warning";
  navItems: PortalNavItem[];
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:flex-row">
      <aside className="w-full shrink-0 border-b border-border bg-surface lg:w-64 lg:border-b-0 lg:border-l">
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
              <Building2 className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold text-ink">علی‌آباد ملک</span>
          </Link>
          <Badge variant={badgeVariant}>{roleLabel}</Badge>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-ink-muted transition hover:bg-brand-soft hover:text-brand-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
          <h1 className="text-base font-bold text-ink">{portalTitle}</h1>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <Link
              href="/"
              className="hidden text-xs font-medium text-ink-muted transition hover:text-brand sm:inline"
            >
              بازگشت به سایت عمومی
            </Link>
            <LogoutButton />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
