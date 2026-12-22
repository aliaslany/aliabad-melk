"use client";

import { useState } from "react";

export type UploadedDocItem = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  signedUrl?: string;
};

export function FileUploader({
  files,
  maxFiles = 10,
  category = "PROPERTY_PHOTO",
  onUploaded,
  onRemove,
  label = "افزودن تصاویر یا مدارک (اختیاری)",
}: {
  files: UploadedDocItem[];
  maxFiles?: number;
  category?: "PROPERTY_PHOTO" | "DEED" | "OTHER";
  onUploaded: (doc: UploadedDocItem) => void;
  onRemove?: (id: string) => void;
  label?: string;
}) {
  const [selectedCategory, setSelectedCategory] = useState(category);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (files.length >= maxFiles) {
      setError(`حداکثر ${maxFiles} فایل مجاز است.`);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", selectedCategory);
      const res = await fetch("/api/v1/files", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "آپلود فایل ناموفق بود.");
        return;
      }
      onUploaded({
        id: data.document.id,
        originalName: data.document.originalName,
        mimeType: data.document.mimeType,
        sizeBytes: data.document.sizeBytes,
        category: data.document.category,
        signedUrl: data.signedUrl,
      });
    } catch {
      setError("خطا در آپلود فایل.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-dashed border-border bg-canvas p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-ink">{label}</p>
          <p className="text-[11px] text-ink-muted">
            فرمت‌های مجاز: JPG، PNG، WEBP (تا ۱۰ مگابایت) و PDF (تا ۱۵ مگابایت) ·{" "}
            {files.length} / {maxFiles}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedCategory}
            onChange={(e) =>
              setSelectedCategory(e.target.value as "PROPERTY_PHOTO" | "DEED" | "OTHER")
            }
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
          >
            <option value="PROPERTY_PHOTO">تصویر ملک</option>
            <option value="DEED">مدرک / سند</option>
            <option value="OTHER">سایر</option>
          </select>
          <label className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover">
            {uploading ? "در حال ارسال..." : "انتخاب فایل"}
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              disabled={uploading || files.length >= maxFiles}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg bg-danger-soft px-3 py-1.5 text-xs text-danger">{error}</p>
      ) : null}

      {files.length > 0 ? (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
            >
              <div className="min-w-0 truncate">
                <span className="font-medium text-ink">{f.originalName}</span>
                <span className="mr-2 text-ink-muted tabular-nums">
                  ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {f.signedUrl ? (
                  <a
                    href={f.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand hover:underline"
                  >
                    مشاهده
                  </a>
                ) : null}
                {onRemove ? (
                  <button
                    type="button"
                    onClick={() => onRemove(f.id)}
                    className="text-danger hover:underline"
                  >
                    حذف
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
