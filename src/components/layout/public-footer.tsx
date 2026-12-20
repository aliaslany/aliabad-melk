import Link from "next/link";

export function PublicFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-3 sm:px-6">
        <div>
          <p className="font-bold text-ink">علی‌آباد ملک</p>
          <p className="mt-2 leading-7 text-ink-muted">
            سامانه خصوصی مدیریت دفاتر املاک (CRM) و ارتباط مستقیم مشتریان با دفاتر انتخابی
            در شهرستان علی‌آباد کتول، روستاها و مناطق ییلاقی اطراف.
          </p>
        </div>

        <div>
          <p className="font-semibold text-ink">دسترسی سریع</p>
          <ul className="mt-2 space-y-2 text-ink-muted">
            <li><Link href="/submit/file" className="hover:text-brand">ثبت فایل ملکی</Link></li>
            <li><Link href="/submit/request" className="hover:text-brand">ثبت درخواست خرید یا اجاره</Link></li>
            <li><Link href="/agencies" className="hover:text-brand">فهرست دفاتر تأییدشده</Link></li>
            <li><Link href="/guide" className="hover:text-brand">راهنمای دو زمان مستقل رسیدگی</Link></li>
          </ul>
        </div>

        <div>
          <p className="font-semibold text-ink">پنل‌های کاربری</p>
          <ul className="mt-2 space-y-2 text-ink-muted">
            <li><Link href="/customer" className="hover:text-brand">پنل مشتری</Link></li>
            <li><Link href="/agency" className="hover:text-brand">پنل مدیر دفتر املاک</Link></li>
            <li><Link href="/agent" className="hover:text-brand">پنل مشاور</Link></li>
            <li><Link href="/admin" className="hover:text-brand">مدیریت مرکزی</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border py-4 text-center text-xs text-ink-muted">
        هیچ فایل خصوصی، شماره تماس مالک یا نشانی دقیق در صفحات عمومی نمایش داده نمی‌شود.
      </div>
    </footer>
  );
}
