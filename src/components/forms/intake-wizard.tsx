"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ProfileGate } from "@/components/auth/profile-gate";
import { FileUploader, type UploadedDocItem } from "@/components/forms/file-uploader";
import type { ResolvedFormField } from "@/modules/forms/engine";

const MapPinPicker = dynamic(
  () => import("@/components/forms/map-pin-picker").then((m) => m.MapPinPicker),
  { ssr: false, loading: () => <div className="h-64 rounded-xl bg-surface-muted animate-pulse" /> }
);

type LocationOpt = {
  id: string;
  nameFa: string;
  kind?: string;
  aliasesJson?: string[] | null;
  latitude?: number | null;
  longitude?: number | null;
};
type DealTypeOpt = { id: string; code: string; nameFa: string; direction: string };
type PropertyTypeOpt = { id: string; code: string; nameFa: string; category: string };
type AgencyOpt = { id: string; slug: string; nameFa: string; isCentralDefault: boolean };

const STEP_LABELS = [
  "۱. دفتر مسئول",
  "۲. جایگاه",
  "۳. نوع ملک",
  "۴. مشخصات",
  "۵. موقعیت و نقشه",
  "۶. مدارک و بازبینی",
];

type InitialDraft = {
  draftCaseId: string;
  agencyId: string;
  kind: "PROPERTY_FILE" | "CLIENT_REQUEST";
  dealTypeId: string;
  roles?: Array<{ dealTypeId: string; kind?: "PROPERTY_FILE" | "CLIENT_REQUEST" }>;
  propertyTypeId: string;
  locationId: string | null;
  desiredLocationIds?: string[];
  documents?: UploadedDocItem[];
  pendingLocationRequestId: string | null;
  manualLocationName: string | null;
  latitude: number | null;
  longitude: number | null;
  addressNote: string | null;
  title: string;
  description: string;
  areaSqm: number | null;
  priceTotalToman: number | null;
  depositToman: number | null;
  monthlyRentToman: number | null;
  deedStatus: string;
  exactAddress?: string;
  ownerContact?: string;
  payload: Record<string, unknown>;
} | null;

export function IntakeWizard({
  kind,
  locations,
  dealTypes,
  propertyTypes,
  agencies,
  preselectedSlug,
  isAuthenticated,
  initialProfileCompleted = true,
  initialFirstName,
  initialLastName,
  maxAttachments = 10,
  initialDraft = null,
}: {
  kind: "PROPERTY_FILE" | "CLIENT_REQUEST";
  locations: LocationOpt[];
  dealTypes: DealTypeOpt[];
  propertyTypes: PropertyTypeOpt[];
  agencies: AgencyOpt[];
  preselectedSlug?: string;
  isAuthenticated: boolean;
  initialProfileCompleted?: boolean;
  initialFirstName?: string | null;
  initialLastName?: string | null;
  maxAttachments?: number;
  initialDraft?: InitialDraft;
}) {
  const router = useRouter();
  const [profileDone, setProfileDone] = useState(!isAuthenticated || initialProfileCompleted);
  const [step, setStep] = useState(0);

  const defaultAgency = useMemo(() => {
    if (initialDraft?.agencyId) return initialDraft.agencyId;
    if (preselectedSlug) {
      const found = agencies.find((a) => a.slug === preselectedSlug);
      if (found) return found.id;
    }
    return agencies.find((a) => a.isCentralDefault)?.id ?? agencies[0]?.id ?? "";
  }, [agencies, initialDraft?.agencyId, preselectedSlug]);

  // Step 1: Agency
  const [selectedAgencyId, setSelectedAgencyId] = useState(defaultAgency);

  // Step 2: Multi-role selection
  const initialRoleIds = useMemo(() => {
    if (initialDraft?.roles && initialDraft.roles.length > 0) {
      return initialDraft.roles.map((r) => r.dealTypeId);
    }
    if (initialDraft?.dealTypeId) return [initialDraft.dealTypeId];
    const matched = dealTypes.filter((d) =>
      kind === "PROPERTY_FILE"
        ? d.direction === "OFFER" || d.direction === "BOTH"
        : d.direction === "REQUEST" || d.direction === "BOTH"
    );
    return matched[0] ? [matched[0].id] : dealTypes[0] ? [dealTypes[0].id] : [];
  }, [dealTypes, initialDraft?.dealTypeId, initialDraft?.roles, kind]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(initialRoleIds);

  // Step 3: Property Type
  const [propertyTypeId, setPropertyTypeId] = useState(
    initialDraft?.propertyTypeId ?? propertyTypes[0]?.id ?? ""
  );

  // Step 4: Dynamic Schema + Values
  const [fields, setFields] = useState<ResolvedFormField[]>([]);
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    if (!initialDraft) return {};
    return {
      ...initialDraft.payload,
      ...(initialDraft.title ? { title: initialDraft.title } : {}),
      ...(initialDraft.description ? { description: initialDraft.description } : {}),
      ...(initialDraft.areaSqm != null ? { areaSqm: initialDraft.areaSqm } : {}),
      ...(initialDraft.priceTotalToman != null ? { priceTotalToman: initialDraft.priceTotalToman } : {}),
      ...(initialDraft.depositToman != null ? { depositToman: initialDraft.depositToman } : {}),
      ...(initialDraft.monthlyRentToman != null ? { monthlyRentToman: initialDraft.monthlyRentToman } : {}),
      ...(initialDraft.deedStatus ? { deedStatus: initialDraft.deedStatus } : {}),
      ...(initialDraft.exactAddress ? { exactAddress: initialDraft.exactAddress } : {}),
      ...(initialDraft.ownerContact ? { ownerContact: initialDraft.ownerContact } : {}),
    };
  });

  // Step 5: Locations + Map Pin + Manual Location Request
  const [locQuery, setLocQuery] = useState("");
  const [locationId, setLocationId] = useState(initialDraft?.locationId ?? locations[0]?.id ?? "");
  const [desiredLocationIds, setDesiredLocationIds] = useState<string[]>(
    initialDraft?.desiredLocationIds ?? []
  );
  const [showManualLoc, setShowManualLoc] = useState(
    Boolean(initialDraft?.manualLocationName || initialDraft?.pendingLocationRequestId)
  );
  const [manualLocName, setManualLocName] = useState(initialDraft?.manualLocationName ?? "");
  const [manualLocKind, setManualLocKind] = useState<"NEIGHBORHOOD" | "VILLAGE" | "SUMMER_AREA" | "CITY">("NEIGHBORHOOD");
  const [pendingLocationRequestId, setPendingLocationRequestId] = useState<string | null>(
    initialDraft?.pendingLocationRequestId ?? null
  );
  const [manualLocSavedMsg, setManualLocSavedMsg] = useState<string | null>(
    initialDraft?.pendingLocationRequestId ? "درخواست افزودن این مکان قبلاً ثبت شده است." : null
  );
  const [addressNote, setAddressNote] = useState(initialDraft?.addressNote ?? "");
  const [latitude, setLatitude] = useState<number | null>(initialDraft?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(initialDraft?.longitude ?? null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Step 6: Uploads + Consent + Draft
  const [uploadedFiles, setUploadedFiles] = useState<UploadedDocItem[]>(
    initialDraft?.documents ?? []
  );
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [draftCaseId, setDraftCaseId] = useState<string | null>(initialDraft?.draftCaseId ?? null);
  const [draftSavedMsg, setDraftSavedMsg] = useState<string | null>(
    initialDraft ? "پیش‌نویس بازیابی شد؛ می‌توانید مراحل را ادامه دهید." : null
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCases, setCreatedCases] = useState<Array<{ trackingCode: string; roleName: string }> | null>(null);

  const primaryRole = dealTypes.find((d) => d.id === selectedRoleIds[0]) ?? dealTypes[0];
  const selectedProp = propertyTypes.find((p) => p.id === propertyTypeId) ?? propertyTypes[0];
  const hasRequestRole = selectedRoleIds.some((id) => {
    const dt = dealTypes.find((d) => d.id === id);
    return dt?.direction === "REQUEST" || (dt?.direction === "BOTH" && kind === "CLIENT_REQUEST");
  });
  const hasPropertyRole = selectedRoleIds.some((id) => {
    const dt = dealTypes.find((d) => d.id === id);
    return dt?.direction === "OFFER" || (dt?.direction === "BOTH" && kind === "PROPERTY_FILE");
  });

  // Fetch & merge 3-factor dynamic schemas across ALL selected roles + propertyType
  useEffect(() => {
    if (selectedRoleIds.length === 0 || !selectedProp) return;
    let active = true;
    setLoadingSchema(true);
    const roleSpecs = selectedRoleIds
      .map((id) => dealTypes.find((d) => d.id === id))
      .filter((d): d is DealTypeOpt => Boolean(d));

    Promise.all(
      roleSpecs.map((dt) => {
        const effKind =
          dt.direction === "REQUEST"
            ? "CLIENT_REQUEST"
            : dt.direction === "OFFER"
            ? "PROPERTY_FILE"
            : kind;
        return fetch(
          `/api/v1/forms/schema?kind=${encodeURIComponent(effKind)}&dealType=${encodeURIComponent(
            dt.code
          )}&propertyType=${encodeURIComponent(selectedProp.code)}`
        ).then((r) => r.json());
      })
    )
      .then((responses) => {
        if (!active) return;
        const merged = new Map<string, ResolvedFormField>();
        for (const d of responses) {
          if (!d.ok || !Array.isArray(d.fields)) continue;
          for (const f of d.fields as ResolvedFormField[]) {
            const prev = merged.get(f.code);
            if (!prev) {
              merged.set(f.code, f);
            } else {
              merged.set(f.code, {
                ...prev,
                isRequired: prev.isRequired || f.isRequired,
              });
            }
          }
        }
        setFields(
          Array.from(merged.values()).sort(
            (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)
          )
        );
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingSchema(false);
      });
    return () => {
      active = false;
    };
  }, [dealTypes, kind, selectedProp, selectedRoleIds]);

  const filteredLocations = useMemo(() => {
    const q = locQuery.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter((l) => {
      if (l.nameFa.toLowerCase().includes(q)) return true;
      return (l.aliasesJson ?? []).some((a) => String(a).toLowerCase().includes(q));
    });
  }, [locations, locQuery]);

  function setVal(code: string, val: unknown) {
    setValues((prev) => ({ ...prev, [code]: val }));
  }

  function isFieldVisibleClient(f: ResolvedFormField): boolean {
    if (!f.condition) return true;
    return values[f.condition.field] === f.condition.equals;
  }

  async function saveDraft() {
    if (!isAuthenticated || !primaryRole || !selectedProp) return;
    setDraftSavedMsg("در حال ذخیره پیش‌نویس...");
    try {
      const payload = buildSubmitPayload(false);
      const url = draftCaseId ? `/api/v1/requests/draft/${draftCaseId}` : "/api/v1/requests/draft";
      const res = await fetch(url, {
        method: draftCaseId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          dealTypeId: primaryRole.id,
          roles: payload.roles,
          propertyTypeId: selectedProp.id,
          selectedAgencyId,
          locationId: payload.locationId,
          desiredLocationIds,
          pendingLocationRequestId,
          manualLocationName: manualLocName || null,
          latitude,
          longitude,
          addressNote: addressNote || null,
          title: (values.title as string) || "پیش‌نویس بدون عنوان",
          description: (values.description as string) || null,
          areaSqm: payload.areaSqm,
          priceTotalToman: payload.priceTotalToman,
          depositToman: payload.depositToman,
          monthlyRentToman: payload.monthlyRentToman,
          deedStatus: payload.deedStatus,
          exactAddress: payload.exactAddress,
          ownerContact: payload.ownerContact,
          payload: payload.payload,
          documentIds: uploadedFiles.map((f) => f.id),
          originAgencySlug: preselectedSlug ?? null,
        }),
      });
      const data = await res.json();
      if (data.ok && data.draftCaseId) {
        setDraftCaseId(data.draftCaseId);
        setDraftSavedMsg("پیش‌نویس ذخیره شد (تایمر ۲۴ ساعته هنوز شروع نشده است).");
      } else {
        setDraftSavedMsg(null);
      }
    } catch {
      setDraftSavedMsg(null);
    }
  }

  function buildSubmitPayload(requireConsent: boolean) {
    const numOrNull = (k: string) => {
      const raw = values[k];
      if (raw === undefined || raw === null || raw === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.round(n) : null;
    };
    const strOrNull = (k: string) => {
      const raw = values[k];
      return typeof raw === "string" && raw.trim() ? raw.trim() : null;
    };

    const extraPayload: Record<string, unknown> = {};
    for (const f of fields) {
      if (!isFieldVisibleClient(f)) continue;
      if (
        ["title", "description", "areaSqm", "priceTotalToman", "depositToman", "monthlyRentToman", "deedStatus", "exactAddress", "ownerContact"].includes(
          f.code
        )
      ) {
        continue;
      }
      if (values[f.code] !== undefined && values[f.code] !== "") {
        extraPayload[f.code] =
          f.inputType === "NUMBER" || f.inputType === "MONEY_TOMAN"
            ? Number(values[f.code])
            : values[f.code];
      }
    }

    return {
      kind,
      dealTypeId: primaryRole!.id,
      roles: selectedRoleIds.map((id) => {
        const dt = dealTypes.find((d) => d.id === id);
        return {
          dealTypeId: id,
          kind: dt?.direction === "REQUEST" ? "CLIENT_REQUEST" : dt?.direction === "OFFER" ? "PROPERTY_FILE" : kind,
        };
      }),
      propertyTypeId: selectedProp!.id,
      locationId: showManualLoc ? null : hasPropertyRole ? locationId || null : null,
      desiredLocationIds: !showManualLoc && hasRequestRole ? desiredLocationIds : [],
      pendingLocationRequestId,
      manualLocationName: showManualLoc && manualLocName.trim() ? manualLocName.trim() : null,
      latitude,
      longitude,
      addressNote: addressNote.trim() || null,
      title: strOrNull("title") ?? `${selectedProp?.nameFa ?? "ملک"} - ${primaryRole?.nameFa ?? ""}`,
      description: strOrNull("description") ?? undefined,
      areaSqm: numOrNull("areaSqm") ?? numOrNull("landAreaSqm"),
      priceTotalToman: numOrNull("priceTotalToman"),
      depositToman: numOrNull("depositToman"),
      monthlyRentToman: numOrNull("monthlyRentToman"),
      deedStatus: strOrNull("deedStatus"),
      exactAddress: strOrNull("exactAddress"),
      ownerContact: strOrNull("ownerContact"),
      payload: extraPayload,
      selectedAgencyId,
      originAgencySlug: preselectedSlug ?? null,
      // Flowchart 2 Option A: handling duration chosen AFTER office approval
      selectedDuration: null,
      requireMapPin: true,
      consentAccepted: requireConsent ? true : consentAccepted,
      documentIds: uploadedFiles.map((f) => f.id),
    };
  }

  async function handleSubmitManualLocation() {
    if (!isAuthenticated) {
      router.push(`/login?next=${encodeURIComponent(kind === "PROPERTY_FILE" ? "/submit/file" : "/submit/request")}`);
      return;
    }
    if (manualLocName.trim().length < 2) {
      setError("نام مکان پیشنهادی را وارد کنید.");
      return;
    }
    setError(null);
    const res = await fetch("/api/v1/location-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestedNameFa: manualLocName.trim(),
        suggestedKind: manualLocKind,
        latitude,
        longitude,
        addressNote: addressNote || null,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.message ?? "ثبت درخواست مکان ناموفق بود.");
      return;
    }
    setPendingLocationRequestId(data.locationRequest.id);
    setManualLocSavedMsg(
      "درخواست افزودن این مکان ثبت شد و پس از تأیید مدیر سامانه در فهرست رسمی نمایش داده می‌شود. می‌توانید ادامه دهید."
    );
  }

  function validateStep(idx: number): string | null {
    if (idx === 0 && !selectedAgencyId) return "انتخاب دفتر املاک مسئول الزامی است.";
    if (idx === 1 && selectedRoleIds.length === 0) return "حداقل یک جایگاه انتخاب کنید.";
    if (idx === 2 && !propertyTypeId) return "انتخاب نوع ملک الزامی است.";
    if (idx === 3) {
      for (const f of fields) {
        if (!isFieldVisibleClient(f) || !f.isRequired) continue;
        const v = values[f.code];
        if (v === undefined || v === null || (typeof v === "string" && !v.trim())) {
          return `تکمیل فیلد «${f.labelFa}» الزامی است.`;
        }
      }
    }
    if (idx === 4) {
      if (showManualLoc && !manualLocName.trim()) {
        return "نام مکان دستی را وارد کنید یا از فهرست انتخاب نمایید.";
      }
      if (showManualLoc && isAuthenticated && !pendingLocationRequestId) {
        return "لطفاً ابتدا دکمه «ثبت درخواست افزودن مکان» را بزنید تا مکان جدید برای تأیید مدیر سامانه ثبت شود.";
      }
      if (!showManualLoc && hasPropertyRole && !locationId) {
        return "موقعیت ملک را انتخاب کنید.";
      }
      if (!showManualLoc && hasRequestRole && desiredLocationIds.length === 0) {
        return "حداقل یک محدوده مورد تقاضا انتخاب کنید.";
      }
      if (latitude == null || longitude == null) {
        return "ثبت نقطه دقیق روی نقشه الزامی است.";
      }
    }
    return null;
  }

  function goNext() {
    const err = validateStep(step);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    if (isAuthenticated && step >= 2) {
      void saveDraft();
    }
    setStep((s) => Math.min(STEP_LABELS.length - 1, s + 1));
  }

  async function handleFinalSubmit() {
    if (!isAuthenticated) {
      const next = kind === "PROPERTY_FILE" ? "/submit/file" : "/submit/request";
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    for (let i = 0; i <= 4; i++) {
      const e = validateStep(i);
      if (e) {
        setStep(i);
        setError(e);
        return;
      }
    }
    if (!consentAccepted) {
      setError("تأیید رضایت‌نامه الزامی است.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const endpoint = draftCaseId ? `/api/v1/requests/draft/${draftCaseId}/submit` : "/api/v1/requests";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildSubmitPayload(true)),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "ثبت نهایی ناموفق بود.");
        return;
      }
      const list = Array.isArray(data.cases)
        ? data.cases.map((c: { trackingCode: string; customerRoleCode?: string }) => ({
            trackingCode: c.trackingCode,
            roleName:
              dealTypes.find((d) => d.code === c.customerRoleCode)?.nameFa ??
              c.customerRoleCode ??
              "پرونده",
          }))
        : [{ trackingCode: data.trackingCode, roleName: primaryRole?.nameFa ?? "پرونده" }];
      setCreatedCases(list);
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setLoading(false);
    }
  }

  if (isAuthenticated && !profileDone) {
    return (
      <ProfileGate
        initialFirstName={initialFirstName}
        initialLastName={initialLastName}
        onCompleted={() => setProfileDone(true)}
      />
    );
  }

  if (createdCases) {
    const agencyName = agencies.find((a) => a.id === selectedAgencyId)?.nameFa ?? "دفتر انتخاب‌شده";
    return (
      <div className="space-y-4 rounded-2xl border border-brand/30 bg-brand-soft p-6 text-center">
        <h2 className="text-xl font-bold text-brand-ink">ثبت نهایی با موفقیت انجام شد</h2>
        <p className="text-xs text-brand-ink">
          پرونده‌ها صرفاً به دفتر «{agencyName}» ارسال شدند (مهلت پاسخ رسمی: ۲۴ ساعت تقویمی).
          پس از تأیید دفتر، مدت رسیدگی را در پنل مشتری انتخاب خواهید کرد.
        </p>
        <div className="mx-auto max-w-md space-y-2">
          {createdCases.map((c) => (
            <div
              key={c.trackingCode}
              className="flex items-center justify-between rounded-xl bg-surface px-4 py-2.5 text-sm"
            >
              <span className="font-medium text-ink">{c.roleName}</span>
              <span className="font-mono font-bold text-brand">{c.trackingCode}</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => router.push("/customer")}
          className="mt-4 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
        >
          مشاهده و پیگیری در پنل مشتری
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact mobile-first step bar */}
      <div className="flex flex-wrap gap-1.5">
        {STEP_LABELS.map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            onClick={() => {
              if (idx <= step) setStep(idx);
            }}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
              idx === step
                ? "bg-brand text-white"
                : idx < step
                ? "bg-brand-soft text-brand-ink"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {draftSavedMsg ? (
        <p className="rounded-lg bg-brand-soft px-3 py-1.5 text-[11px] text-brand-ink">{draftSavedMsg}</p>
      ) : null}

      {error ? (
        <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      ) : null}

      {/* Step 0: Agency selection */}
      {step === 0 ? (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-ink">انتخاب دفتر املاک مسئول</h2>
          <p className="text-xs text-ink-muted">
            گزینه «علی‌آباد ملک» به عنوان دفتر پیش‌فرض در ابتدای فهرست قرار دارد و هیچ پرونده‌ای
            بدون دفتر مسئول ثبت نهایی نمی‌شود.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {agencies.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedAgencyId(a.id)}
                className={`rounded-xl border px-4 py-3 text-right text-sm transition ${
                  selectedAgencyId === a.id
                    ? "border-brand bg-brand-soft font-bold text-brand-ink"
                    : "border-border bg-surface text-ink hover:border-brand/50"
                }`}
              >
                {a.nameFa}
                {a.isCentralDefault ? (
                  <span className="mr-2 rounded bg-brand/15 px-1.5 py-0.5 text-[10px] text-brand-ink">
                    پیش‌فرض مرکزی
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Step 1: Multi-role selection */}
      {step === 1 ? (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-ink">انتخاب یک یا چند جایگاه</h2>
          <p className="text-xs text-ink-muted">
            در صورت انتخاب چند جایگاه، برای هر جایگاه یک پرونده مستقل با کد پیگیری جداگانه ایجاد
            می‌شود و رد یا بایگانی یکی روی دیگری اثری نخواهد گذاشت.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {dealTypes.map((dt) => {
              const checked = selectedRoleIds.includes(dt.id);
              return (
                <label
                  key={dt.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                    checked
                      ? "border-brand bg-brand-soft font-semibold text-brand-ink"
                      : "border-border bg-surface text-ink"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedRoleIds((prev) =>
                        e.target.checked ? [...prev, dt.id] : prev.filter((id) => id !== dt.id)
                      )
                    }
                  />
                  <span>{dt.nameFa}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Step 2: Property type */}
      {step === 2 ? (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-ink">انتخاب نوع ملک</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {propertyTypes.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => setPropertyTypeId(pt.id)}
                className={`rounded-xl border px-4 py-3 text-right text-sm transition ${
                  propertyTypeId === pt.id
                    ? "border-brand bg-brand-soft font-bold text-brand-ink"
                    : "border-border bg-surface text-ink hover:border-brand/50"
                }`}
              >
                {pt.nameFa}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Step 3: Config-driven 3-factor dynamic fields */}
      {step === 3 ? (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-ink">
            مشخصات {selectedProp?.nameFa} ({primaryRole?.nameFa})
          </h2>
          {loadingSchema ? (
            <p className="text-xs text-ink-muted">در حال بارگذاری فیلدهای متناسب...</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.filter(isFieldVisibleClient).map((f) => {
                const v = values[f.code];
                const label = `${f.labelFa}${f.unitFa ? ` (${f.unitFa})` : ""}${f.isRequired ? " *" : ""}`;

                if (f.inputType === "BOOLEAN") {
                  return (
                    <label
                      key={f.code}
                      className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(v)}
                        onChange={(e) => setVal(f.code, e.target.checked)}
                      />
                      <span>{f.labelFa}</span>
                    </label>
                  );
                }

                if (f.inputType === "SELECT") {
                  return (
                    <label key={f.code} className="block text-sm font-medium text-ink">
                      {label}
                      <select
                        value={typeof v === "string" ? v : ""}
                        onChange={(e) => setVal(f.code, e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand"
                      >
                        <option value="">انتخاب کنید...</option>
                        {f.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.labelFa}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }

                if (f.inputType === "TEXTAREA") {
                  return (
                    <label key={f.code} className="block text-sm font-medium text-ink sm:col-span-2">
                      {label}
                      <textarea
                        rows={3}
                        value={typeof v === "string" ? v : ""}
                        placeholder={f.placeholderFa ?? undefined}
                        onChange={(e) => setVal(f.code, e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand"
                      />
                    </label>
                  );
                }

                return (
                  <label key={f.code} className="block text-sm font-medium text-ink">
                    {label}
                    <input
                      type={f.inputType === "NUMBER" || f.inputType === "MONEY_TOMAN" ? "number" : "text"}
                      min={f.validation.min}
                      max={f.validation.max}
                      step={f.validation.step}
                      value={v === undefined || v === null ? "" : String(v)}
                      placeholder={f.placeholderFa ?? undefined}
                      onChange={(e) => setVal(f.code, e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-brand"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Step 4: Location (alias search, single/multi, manual request) + mandatory map pin */}
      {step === 4 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">موقعیت مکانی (گلستان — علی‌آباد کتول)</h2>
            <button
              type="button"
              onClick={() => {
                setShowManualLoc((prev) => !prev);
                setManualLocSavedMsg(null);
              }}
              className="text-xs font-medium text-brand hover:underline"
            >
              {showManualLoc ? "بازگشت به فهرست رسمی" : "موقعیت من در فهرست نیست (ثبت دستی)"}
            </button>
          </div>

          {!showManualLoc ? (
            <div className="space-y-3">
              <input
                value={locQuery}
                onChange={(e) => setLocQuery(e.target.value)}
                placeholder="جستجو در محلات، روستاها و نام‌های محلی..."
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm outline-none focus:border-brand"
              />
              {hasPropertyRole ? (
                <div className="space-y-1">
                  {hasRequestRole ? (
                    <p className="text-xs font-medium text-ink">موقعیت ملک (برای جایگاه فایل ملکی)</p>
                  ) : null}
                  <select
                    value={locationId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setLocationId(id);
                      const loc = locations.find((l) => l.id === id);
                      if (loc?.latitude != null && loc.longitude != null) {
                        setFocusCoords({ lat: loc.latitude, lng: loc.longitude });
                      }
                    }}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
                  >
                    {filteredLocations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nameFa}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              {hasRequestRole ? (
                <div className="space-y-1">
                  {hasPropertyRole ? (
                    <p className="text-xs font-medium text-ink">محدوده‌های مورد تقاضا (برای جایگاه درخواست مشتری)</p>
                  ) : null}
                  <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-xl border border-border bg-surface p-2 sm:grid-cols-2">
                    {filteredLocations.map((l) => {
                      const checked = desiredLocationIds.includes(l.id);
                      return (
                        <label key={l.id} className="flex items-center gap-2 text-xs text-ink">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setDesiredLocationIds((prev) =>
                                e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                              );
                              if (e.target.checked && l.latitude != null && l.longitude != null) {
                                setFocusCoords({ lat: l.latitude, lng: l.longitude });
                              }
                            }}
                          />
                          {l.nameFa}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-warning/40 bg-warning-soft/30 p-3">
              <p className="text-xs text-ink-muted">
                نام مکان پس از تأیید مدیر سامانه به فهرست رسمی اضافه می‌شود.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  value={manualLocName}
                  onChange={(e) => setManualLocName(e.target.value)}
                  placeholder="نام محله / روستای جدید"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2"
                />
                <select
                  value={manualLocKind}
                  onChange={(e) =>
                    setManualLocKind(
                      e.target.value as "NEIGHBORHOOD" | "VILLAGE" | "SUMMER_AREA" | "CITY"
                    )
                  }
                  className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
                >
                  <option value="NEIGHBORHOOD">محله</option>
                  <option value="VILLAGE">روستا</option>
                  <option value="SUMMER_AREA">ییلاقی</option>
                  <option value="CITY">شهر</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleSubmitManualLocation}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
              >
                ثبت درخواست افزودن مکان
              </button>
              {manualLocSavedMsg ? (
                <p className="text-xs text-brand-ink">{manualLocSavedMsg}</p>
              ) : null}
            </div>
          )}

          <label className="block text-sm font-medium text-ink">
            توضیحات آدرس / نشانی تقریبی
            <input
              value={addressNote}
              onChange={(e) => setAddressNote(e.target.value)}
              placeholder="مثلاً: نزدیک میدان مرکزی، کوچه..."
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm"
            />
          </label>

          <MapPinPicker
            latitude={latitude}
            longitude={longitude}
            focusCoords={focusCoords}
            onChange={({ lat, lng }) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />
        </div>
      ) : null}

      {/* Step 5: Optional uploads & Final review */}
      {step === 5 ? (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-ink">مدارک و بازبینی نهایی</h2>

          {isAuthenticated ? (
            <FileUploader
              files={uploadedFiles}
              maxFiles={maxAttachments}
              onUploaded={(doc) => setUploadedFiles((prev) => [...prev, doc])}
              onRemove={(id) => setUploadedFiles((prev) => prev.filter((f) => f.id !== id))}
            />
          ) : (
            <p className="rounded-xl bg-canvas px-4 py-3 text-xs text-ink-muted">
              آپلود تصویر و مدرک پس از ورود با شماره موبایل فعال است (همچنین پس از ثبت نهایی نیز
              امکان افزودن یا جایگزینی فایل‌ها وجود دارد).
            </p>
          )}

          <div className="space-y-2 rounded-xl border border-border bg-canvas p-4 text-xs">
            <p>
              <strong className="text-ink">دفتر مسئول:</strong>{" "}
              {agencies.find((a) => a.id === selectedAgencyId)?.nameFa}
            </p>
            <p>
              <strong className="text-ink">جایگاه‌های انتخاب‌شده ({selectedRoleIds.length} پرونده مستقل):</strong>{" "}
              {selectedRoleIds.map((id) => dealTypes.find((d) => d.id === id)?.nameFa).join("، ")}
            </p>
            <p>
              <strong className="text-ink">نوع ملک:</strong> {selectedProp?.nameFa}
            </p>
            <p>
              <strong className="text-ink">موقعیت:</strong>{" "}
              {showManualLoc
                ? `${manualLocName} (مکان در انتظار تأیید)`
                : [
                    hasPropertyRole
                      ? `موقعیت ملک: ${locations.find((l) => l.id === locationId)?.nameFa ?? "—"}`
                      : null,
                    hasRequestRole
                      ? `محدوده‌های مورد تقاضا: ${
                          desiredLocationIds
                            .map((id) => locations.find((l) => l.id === id)?.nameFa)
                            .filter(Boolean)
                            .join("، ") || "—"
                        }`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </p>
            <p dir="ltr" className="text-right tabular-nums">
              <strong className="text-ink">مختصات:</strong>{" "}
              {latitude != null && longitude != null ? `${latitude}, ${longitude}` : "ثبت نشده"}
            </p>
            <div className="mt-2 grid gap-1.5 border-t border-border pt-2 sm:grid-cols-2">
              {fields
                .filter(isFieldVisibleClient)
                .filter((f) => values[f.code] !== undefined && values[f.code] !== "")
                .map((f) => {
                  const raw = values[f.code];
                  const display =
                    f.inputType === "BOOLEAN"
                      ? raw
                        ? "بله"
                        : "خیر"
                      : f.inputType === "SELECT"
                      ? f.options.find((o) => o.value === raw)?.labelFa ?? String(raw)
                      : f.inputType === "MONEY_TOMAN"
                      ? `${Number(raw).toLocaleString("fa-IR")} تومان`
                      : `${String(raw)}${f.unitFa ? ` ${f.unitFa}` : ""}`;
                  return (
                    <p key={f.code}>
                      <strong className="text-ink">{f.labelFa}:</strong> {display}
                    </p>
                  );
                })}
            </div>
            {uploadedFiles.length > 0 ? (
              <p>
                <strong className="text-ink">مدارک پیوست ({uploadedFiles.length}):</strong>{" "}
                {uploadedFiles.map((f) => f.originalName).join("، ")}
              </p>
            ) : null}
            <p className="text-ink-muted">
              مدت رسیدگی (۳ روز تا ۶ ماه) پس از تأیید رسمی دفتر توسط شما انتخاب می‌شود و شمارش آن
              از زمان تأیید دفتر آغاز خواهد شد.
            </p>
          </div>

          <label className="flex items-start gap-2.5 text-xs leading-6 text-ink-muted">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-1"
            />
            <span>
              تأیید می‌کنم اطلاعات فوق صحیح است و رضایت دارم صرفاً در اختیار دفتر انتخاب‌شده قرار
              گیرد و در سایت عمومی منتشر نشود.
            </span>
          </label>
        </div>
      ) : null}

      {/* Navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <button
          type="button"
          disabled={step === 0 || loading}
          onClick={() => {
            setError(null);
            setStep((s) => Math.max(0, s - 1));
          }}
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink disabled:opacity-40"
        >
          مرحله قبل
        </button>

        <div className="flex items-center gap-2">
          {isAuthenticated && step < STEP_LABELS.length - 1 ? (
            <button
              type="button"
              onClick={saveDraft}
              className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-ink-muted hover:border-brand"
            >
              ذخیره پیش‌نویس
            </button>
          ) : null}
          {step < STEP_LABELS.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              مرحله بعد
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={handleFinalSubmit}
              className="rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {!isAuthenticated
                ? "ورود با موبایل و ثبت نهایی"
                : loading
                ? "در حال ثبت..."
                : "تأیید و ثبت نهایی"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
