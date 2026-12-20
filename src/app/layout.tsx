import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.SITE_URL ?? "https://melk.startstar.ir";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "علی‌آباد ملک | از فایل تا معامله",
    template: "%s | علی‌آباد ملک",
  },
  description:
    "سامانه یکپارچه مدیریت مستقل دفاتر املاک (CRM) و ارتباط مستقیم مشتریان با دفاتر در شهرستان علی‌آباد کتول",
  alternates: {
    canonical: "/",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa-IR" dir="rtl">
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
