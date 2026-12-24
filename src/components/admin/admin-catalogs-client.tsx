"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type LocRow = {
  id: string;
  slug: string;
  nameFa: string;
  kind: string;
  aliasesJson?: string[] | null;
  isActive: boolean;
};
type PtRow = { id: string; code: string; nameFa: string; category: string; isActive: boolean };
type DtRow = { id: string; code?: string; nameFa: string; isActive: boolean };
type LocReqRow = {
  id: string;
  requestedNameFa: string;
  suggestedKind: string;
  latitude: number | null;
  longitude: number | null;
  addressNote: string | null;
  status: string;
  reviewNote: string | null;
};
type FieldDef = { code: string; labelFa: string };
type FormRule = {
  id: string;
  recordKind: string;
  dealTypeCode: string;
  propertyTypeCode: string;
  fieldCode: string;
  isRequired: boolean;
  isActive: boolean;
  sortOrder: number;
};

export function AdminCatalogsClient({
  initialLocations,
  initialDealTypes,
  initialPropertyTypes,
  initialLocationRequests,
  initialFormFields,
  initialFormRules,
}: {
  initialLocations: LocRow[];
  initialDealTypes: DtRow[];
  initialPropertyTypes: PtRow[];
  initialLocationRequests: LocReqRow[];
  initialFormFields: FieldDef[];
  initialFormRules: FormRule[];
}) {
  const [locations, setLocations] = useState(initialLocations);
  const [propertyTypes, setPropertyTypes] = useState(initialPropertyTypes);
  const [locRequests, setLocRequests] = useState(initialLocationRequests);
  const [formRules, setFormRules] = useState(initialFormRules);

  const [ptCode, setPtCode] = useState("");
  const [ptName, setPtName] = useState("");
  const [ptCategory, setPtCategory] = useState("RESIDENTIAL");
  const [locSlug, setLocSlug] = useState("");
  const [locName, setLocName] = useState("");
  const [locAliases, setLocAliases] = useState("");
  const [locKind, setLocKind] = useState("NEIGHBORHOOD");
  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [editLocAliases, setEditLocAliases] = useState("");
  const [editLocLat, setEditLocLat] = useState("");
  const [editLocLng, setEditLocLng] = useState("");
  const [rejectNoteById, setRejectNoteById] = useState<Record<string, string>>({});

  // Form schema rule creator
  const [ruleKind, setRuleKind] = useState<"PROPERTY_FILE" | "CLIENT_REQUEST" | "BOTH">("PROPERTY_FILE");
  const [ruleDeal, setRuleDeal] = useState("*");
  const [ruleProp, setRuleProp] = useState("*");
  const [ruleField, setRuleField] = useState(initialFormFields[0]?.code ?? "");
  const [ruleReq, setRuleReq] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reviewLocReq(id: string, decision: "APPROVE" | "REJECT") {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/admin/location-requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        reviewNote: decision === "REJECT" ? rejectNoteById[id] : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "بررسی درخواست مکان ناموفق بود.");
      return;
    }
    setLocRequests((prev) => prev.map((r) => (r.id === id ? data.request : r)));
    if (data.location) {
      setLocations((prev) => [...prev, data.location]);
    }
    setFeedback(
      decision === "APPROVE"
        ? "مکان تأیید و به فهرست رسمی اضافه شد."
        : "درخواست مکان رد شد."
    );
  }

  async function toggleLocationActive(id: string, isActive: boolean) {
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "location", data: { id, isActive } }),
    });
    const data = await res.json();
    if (data.ok) {
      setLocations((prev) => prev.map((l) => (l.id === id ? data.item : l)));
      setFeedback("وضعیت مکان به‌روزرسانی شد (سوابق پرونده‌های قبلی محفوظ است).");
    }
  }

  async function saveLocationMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLocId) return;
    setError(null);
    setFeedback(null);
    const aliases = editLocAliases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "location",
        data: {
          id: editingLocId,
          aliases,
          ...(editLocLat ? { latitude: Number(editLocLat) } : {}),
          ...(editLocLng ? { longitude: Number(editLocLng) } : {}),
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ویرایش مکان ناموفق بود.");
      return;
    }
    setLocations((prev) => prev.map((l) => (l.id === editingLocId ? data.item : l)));
    setEditingLocId(null);
    setFeedback("نام‌های محلی و مختصات مکان ذخیره شد.");
  }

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
    const aliases = locAliases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/v1/admin/catalogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "location",
        data: { slug: locSlug, nameFa: locName, aliases, kind: locKind, sortOrder: 50 },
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
    setLocAliases("");
    setFeedback("منطقه جدید اضافه شد.");
  }

  async function saveFormRule(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch("/api/v1/admin/form-schemas", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recordKind: ruleKind,
        dealTypeCode: ruleDeal,
        propertyTypeCode: ruleProp,
        fieldCode: ruleField,
        isRequired: ruleReq,
        isActive: true,
        sortOrder: 40,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ذخیره قاعده فرم ناموفق بود.");
      return;
    }
    setFormRules((prev) => {
      const idx = prev.findIndex((r) => r.id === data.rule.id);
      if (idx >= 0) {
        return prev.map((r) => (r.id === data.rule.id ? data.rule : r));
      }
      return [...prev, data.rule];
    });
    setFeedback("قاعده فرم پویا ذخیره شد.");
  }

  const pendingLocReqs = locRequests.filter((r) => r.status === "PENDING");

  return (
    <div className="space-y-6">
      {feedback ? <p className="rounded-xl bg-brand-soft px-4 py-2 text-xs text-brand-ink">{feedback}</p> : null}
      {error ? <p className="rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">{error}</p> : null}

      {/* Pending custom location requests queue */}
      <Card className="space-y-3 border-warning/40">
        <h3 className="text-base font-bold text-ink">
          درخواست‌های افزودن مکان جدید ({pendingLocReqs.length} در انتظار بررسی)
        </h3>
        {pendingLocReqs.length === 0 ? (
          <p className="text-xs text-ink-muted">در حال حاضر درخواست مکان جدیدی در صف نیست.</p>
        ) : (
          <div className="space-y-2">
            {pendingLocReqs.map((r) => (
              <div key={r.id} className="space-y-2 rounded-xl border border-border bg-canvas p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">{r.requestedNameFa}</p>
                    <p className="text-ink-muted">
                      نوع پیشنهادی: {r.suggestedKind}
                      {r.addressNote ? ` · ${r.addressNote}` : ""}
                      {r.latitude != null && r.longitude != null
                        ? ` · (${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)})`
                        : ""}
                    </p>
                  </div>
                  <Badge variant="warning">در انتظار تأیید</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => reviewLocReq(r.id, "APPROVE")}
                    className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
                  >
                    تأیید و افزودن به لیست رسمی
                  </button>
                  <input
                    value={rejectNoteById[r.id] ?? ""}
                    onChange={(e) =>
                      setRejectNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="دلیل رد (الزامی)"
                    className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => reviewLocReq(r.id, "REJECT")}
                    className="rounded-lg bg-danger px-3 py-1.5 font-semibold text-white"
                  >
                    رد درخواست
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <h3 className="text-base font-bold text-ink">مناطق جغرافیایی ({locations.length})</h3>
        <div className="flex flex-wrap gap-2">
          {locations.map((loc) => (
            <div key={loc.id} className="flex items-center gap-1 rounded-full border border-border bg-canvas px-2 py-0.5">
              <button
                type="button"
                onClick={() => toggleLocationActive(loc.id, !loc.isActive)}
                title="کلیک برای فعال/غیرفعال‌سازی (بدون حذف سوابق قبلی)"
              >
                <Badge variant={loc.isActive ? "brand" : "danger"}>{loc.nameFa}</Badge>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingLocId(loc.id);
                  setEditLocAliases((loc.aliasesJson ?? []).join(", "));
                  setEditLocLat("");
                  setEditLocLng("");
                }}
                className="text-[10px] text-ink-muted hover:text-brand"
                title="ویرایش نام‌های محلی و مختصات"
              >
                ویرایش
              </button>
            </div>
          ))}
        </div>
        {editingLocId ? (
          <form onSubmit={saveLocationMeta} className="grid gap-2 rounded-xl bg-canvas p-3 sm:grid-cols-5">
            <input
              value={editLocAliases}
              onChange={(e) => setEditLocAliases(e.target.value)}
              placeholder="نام‌های محلی / جایگزین (با کاما)"
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs sm:col-span-2"
            />
            <input
              type="number"
              step="any"
              dir="ltr"
              value={editLocLat}
              onChange={(e) => setEditLocLat(e.target.value)}
              placeholder="Latitude"
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
            />
            <input
              type="number"
              step="any"
              dir="ltr"
              value={editLocLng}
              onChange={(e) => setEditLocLng(e.target.value)}
              placeholder="Longitude"
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
            />
            <div className="flex gap-1">
              <button type="submit" className="flex-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white">
                ذخیره
              </button>
              <button
                type="button"
                onClick={() => setEditingLocId(null)}
                className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink-muted"
              >
                لغو
              </button>
            </div>
          </form>
        ) : null}
        <form onSubmit={addLocation} className="grid gap-2 border-t border-border pt-4 sm:grid-cols-5">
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
          <input
            value={locAliases}
            onChange={(e) => setLocAliases(e.target.value)}
            placeholder="نام‌های محلی (با کاما)"
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs"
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
        <h3 className="text-base font-bold text-ink">انواع معامله / جایگاه‌ها ({initialDealTypes.length})</h3>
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

      {/* Dynamic Form Schema Rules Manager */}
      <Card className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-ink">قواعد فرم پویا ({formRules.length} قاعده فعال)</h3>
          <p className="mt-1 text-xs text-ink-muted">
            فیلدهای اجباری یا اختیاری را برای هر ترکیب (نوع رکورد + جایگاه + نوع ملک) بدون تغییر کد
            مدیریت کنید. از <span className="font-mono">*</span> به عنوان همه موارد استفاده نمایید.
          </p>
        </div>
        <form onSubmit={saveFormRule} className="grid gap-2 sm:grid-cols-6">
          <select
            value={ruleKind}
            onChange={(e) => setRuleKind(e.target.value as typeof ruleKind)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
          >
            <option value="PROPERTY_FILE">فایل ملکی</option>
            <option value="CLIENT_REQUEST">درخواست مشتری</option>
            <option value="BOTH">هر دو</option>
          </select>
          <input
            dir="ltr"
            value={ruleDeal}
            onChange={(e) => setRuleDeal(e.target.value.toUpperCase())}
            placeholder="Deal (* or SALE)"
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs"
          />
          <input
            dir="ltr"
            value={ruleProp}
            onChange={(e) => setRuleProp(e.target.value.toUpperCase())}
            placeholder="Type (* or VILLA)"
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs"
          />
          <select
            value={ruleField}
            onChange={(e) => setRuleField(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
          >
            {initialFormFields.map((f) => (
              <option key={f.code} value={f.code}>
                {f.labelFa}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 px-2 text-xs">
            <input
              type="checkbox"
              checked={ruleReq}
              onChange={(e) => setRuleReq(e.target.checked)}
            />
            اجباری
          </label>
          <button type="submit" className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white">
            ذخیره قاعده
          </button>
        </form>
      </Card>
    </div>
  );
}
