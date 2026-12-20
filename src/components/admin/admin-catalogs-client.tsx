"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type LocRow = { id: string; slug: string; nameFa: string; kind: string; isActive: boolean };
type PtRow = { id: string; code: string; nameFa: string; category: string; isActive: boolean };
type DtRow = { id: string; nameFa: string; isActive: boolean };

export function AdminCatalogsClient({
  initialLocations,
  initialDealTypes,
  initialPropertyTypes,
}: {
  initialLocations: LocRow[];
  initialDealTypes: DtRow[];
  initialPropertyTypes: PtRow[];
}) {
  const [locations, setLocations] = useState(initialLocations);
  const [propertyTypes, setPropertyTypes] = useState(initialPropertyTypes);
  const [ptCode, setPtCode] = useState("");
  const [ptName, setPtName] = useState("");
  const [ptCategory, setPtCategory] = useState("RESIDENTIAL");
  const [locSlug, setLocSlug] = useState("");
  const [locName, setLocName] = useState("");
  const [locKind, setLocKind] = useState("NEIGHBORHOOD");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function addPropertyType(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "property_type",
        data: { code: ptCode, nameFa: ptName, category: ptCategory, sortOrder: 60 },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت نوع ملک ناموفق بود.");
      return;
    }
    setPropertyTypes((prev) => [...prev, data.item]);
    setPtCode("");
    setPtName("");
    setFeedback("نوع ملک جدید اضافه شد.");
  }

  async function togglePropertyType(id: string, isActive: boolean) {
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isActive }),
    });
    const data = await res.json();
    if (data.ok) {
      setPropertyTypes((prev) => prev.map((p) => (p.id === id ? data.item : p)));
    }
  }

  async function addLocation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "location",
        data: { slug: locSlug, nameFa: locName, kind: locKind, sortOrder: 50 },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت منطقه ناموفق بود.");
      return;
    }
    setLocations((prev) => [...prev, data.item]);
    setLocSlug("");
    setLocName("");
    setFeedback("منطقه جدید اضافه شد.");
  }

  return (
    <div className="space-y-6">
      {feedback ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-xs text-brand-ink">{feedback}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">{error}</p> : null}

      <Card className="space-y-4">
        <h3 className="text-base font-bold text-ink">مناطق جغرافیایی ({locations.length})</h3>
        <div className="flex flex-wrap gap-2">
          {locations.map((loc) => (
            <Badge key={loc.id} variant={loc.isActive ? "brand" : "neutral"}>
              {loc.nameFa}
            </Badge>
          ))}
        </div>
        <form onSubmit={addLocation} className="grid gap-2 border-t border-border pt-4 sm:grid-cols-4">
          <input
            required
            value={locName}
            onChange={(e) => setLocName(e.target.value)}
            placeholder="نام فارسی محله / روستا"
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
          />
          <input
            required
            dir="ltr"
            value={locSlug}
            onChange={(e) => setLocSlug(e.target.value)}
            placeholder="slug-english"
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-left font-mono text-xs"
          />
          <select
            value={locKind}
            onChange={(e) => setLocKind(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
          >
            <option value="NEIGHBORHOOD">محله</option>
            <option value="VILLAGE">روستا</option>
            <option value="SUMMER_AREA">منطقه ییلاقی</option>
            <option value="CITY">شهر</option>
          </select>
          <button type="submit" className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white">
            افزودن منطقه
          </button>
        </form>
      </Card>

      <Card className="space-y-3">
        <h3 className="text-base font-bold text-ink">انواع معامله ({initialDealTypes.length})</h3>
        <div className="flex flex-wrap gap-2">
          {initialDealTypes.map((dt) => (
            <Badge key={dt.id} variant={dt.isActive ? "neutral" : "warning"}>
              {dt.nameFa}
            </Badge>
          ))}
        </div>
      </Card>

      <Card className="space-y-4">
        <h3 className="text-base font-bold text-ink">انواع ملک ({propertyTypes.length})</h3>
        <div className="flex flex-wrap gap-2">
          {propertyTypes.map((pt) => (
            <button
              key={pt.id}
              type="button"
              onClick={() => togglePropertyType(pt.id, !pt.isActive)}
              title="کلیک برای فعال/غیرفعال‌سازی"
            >
              <Badge variant={pt.isActive ? "brand" : "danger"}>{pt.nameFa}</Badge>
            </button>
          ))}
        </div>
        <form onSubmit={addPropertyType} className="grid gap-2 border-t border-border pt-4 sm:grid-cols-4">
          <input
            required
            value={ptName}
            onChange={(e) => setPtName(e.target.value)}
            placeholder="نام فارسی نوع ملک"
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
          />
          <input
            required
            dir="ltr"
            value={ptCode}
            onChange={(e) => setPtCode(e.target.value)}
            placeholder="CODE_UPPER"
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-left font-mono text-xs"
          />
          <select
            value={ptCategory}
            onChange={(e) => setPtCategory(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
          >
            <option value="RESIDENTIAL">مسکونی</option>
            <option value="LAND">زمین</option>
            <option value="COMMERCIAL">تجاری/اداری</option>
            <option value="INDUSTRIAL">صنعتی</option>
            <option value="AGRICULTURAL">کشاورزی/باغ</option>
            <option value="OTHER">سایر</option>
          </select>
          <button type="submit" className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white">
            افزودن نوع ملک
          </button>
        </form>
      </Card>
    </div>
  );
}
