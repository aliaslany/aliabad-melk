import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "@/components/layout/portal-shell";
import { getCurrentSession } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const NAV_ITEMS = [
  { href: "/customer", label: "پرونده‌های من" },
  { href: "/submit/file", label: "ثبت فایل جدید" },
  { href: "/submit/request", label: "ثبت درخواست جدید" },
  { href: "/agencies", label: "انتخاب / مشاهده دفاتر" },
];

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const auth = await getCurrentSession();
  if (!auth) {
    redirect("/login?next=/customer");
  }
  return (
    <PortalShell portalTitle="پنل مشتریان" roleLabel="مشتری" navItems={NAV_ITEMS}>
      {children}
    </PortalShell>
  );
}
