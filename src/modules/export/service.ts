import { desc, eq } from "drizzle-orm";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencyCustomers,
  agencyRequestCases,
  dealTypes,
  listings,
  locations,
  properties,
  propertyTypes,
  publicRequests,
} from "@/db/schema";
import { formatJalaliDateTime } from "@/lib/timers";
import { writeAuditLog } from "@/modules/audit/service";

export type ExportDataset = "customers" | "listings" | "cases" | "all";
export type ExportFormat = "csv" | "json";

/**
 * Neutralizes CSV/Excel formula injection (OWASP) and wraps cells in RFC-4180 quotes.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[\s]*[=+\-@|]/.test(str) || /^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  // UTF-8 BOM so Excel renders Persian text cleanly without mojibake
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function exportAgencyCrmData(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    dataset: ExportDataset;
    format: ExportFormat;
    ipAddress?: string | null;
  }
): Promise<{ contentType: string; filename: string; body: string }> {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const needCustomers = params.dataset === "customers" || params.dataset === "all";
  const needListings = params.dataset === "listings" || params.dataset === "all";
  const needCases = params.dataset === "cases" || params.dataset === "all";

  const data = await withDbContext(db, params.ctx, async (tx) => {
    const customerRows = needCustomers
      ? await tx
          .select({
            id: agencyCustomers.id,
            fullName: agencyCustomers.fullName,
            phone: agencyCustomers.phone,
            source: agencyCustomers.source,
            minBudgetToman: agencyCustomers.minBudgetToman,
            maxBudgetToman: agencyCustomers.maxBudgetToman,
            maxRentToman: agencyCustomers.maxRentToman,
            minAreaSqm: agencyCustomers.minAreaSqm,
            maxAreaSqm: agencyCustomers.maxAreaSqm,
            smsOptOut: agencyCustomers.smsOptOut,
            followUpStatus: agencyCustomers.followUpStatus,
            internalNotes: agencyCustomers.internalNotes,
            createdAt: agencyCustomers.createdAt,
            archivedAt: agencyCustomers.archivedAt,
          })
          .from(agencyCustomers)
          .where(eq(agencyCustomers.agencyId, params.agencyId))
          .orderBy(desc(agencyCustomers.createdAt))
      : [];

    const listingRows = needListings
      ? await tx
          .select({
            id: listings.id,
            fileCode: listings.fileCode,
            title: properties.title,
            dealType: dealTypes.nameFa,
            propertyType: propertyTypes.nameFa,
            location: locations.nameFa,
            status: listings.status,
            areaSqm: properties.areaSqm,
            rooms: properties.rooms,
            deedStatus: properties.deedStatus,
            priceTotalToman: listings.priceTotalToman,
            depositToman: listings.depositToman,
            monthlyRentToman: listings.monthlyRentToman,
            description: listings.description,
            isPubliclyListed: listings.isPubliclyListed,
            publicApprovalStatus: listings.publicApprovalStatus,
            createdAt: listings.createdAt,
            archivedAt: listings.archivedAt,
          })
          .from(listings)
          .innerJoin(properties, eq(listings.propertyId, properties.id))
          .innerJoin(locations, eq(properties.locationId, locations.id))
          .innerJoin(propertyTypes, eq(properties.propertyTypeId, propertyTypes.id))
          .innerJoin(dealTypes, eq(listings.dealTypeId, dealTypes.id))
          .where(eq(listings.agencyId, params.agencyId))
          .orderBy(desc(listings.createdAt))
      : [];

    const caseRows = needCases
      ? await tx
          .select({
            id: agencyRequestCases.id,
            trackingCode: publicRequests.trackingCode,
            kind: publicRequests.kind,
            title: publicRequests.title,
            status: agencyRequestCases.status,
            areaSqm: publicRequests.areaSqm,
            priceTotalToman: publicRequests.priceTotalToman,
            depositToman: publicRequests.depositToman,
            monthlyRentToman: publicRequests.monthlyRentToman,
            selectedDuration: agencyRequestCases.selectedDuration,
            requestReceivedAt: agencyRequestCases.requestReceivedAt,
            officeRespondedAt: agencyRequestCases.officeRespondedAt,
            handlingExpiresAt: agencyRequestCases.handlingExpiresAt,
            createdAt: agencyRequestCases.createdAt,
          })
          .from(agencyRequestCases)
          .innerJoin(publicRequests, eq(agencyRequestCases.requestId, publicRequests.id))
          .where(eq(agencyRequestCases.agencyId, params.agencyId))
          .orderBy(desc(agencyRequestCases.createdAt))
      : [];

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "AGENCY_CRM_EXPORTED",
      entityType: "agency",
      entityId: params.agencyId,
      diff: {
        dataset: params.dataset,
        format: params.format,
        counts: {
          customers: customerRows.length,
          listings: listingRows.length,
          cases: caseRows.length,
        },
      },
      ipAddress: params.ipAddress ?? null,
    });

    return { customerRows, listingRows, caseRows };
  });

  if (params.format === "json") {
    return {
      contentType: "application/json; charset=utf-8",
      filename: `aliabadmelk-${params.dataset}-${stamp}.json`,
      body: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          dataset: params.dataset,
          ...(needCustomers ? { customers: data.customerRows } : {}),
          ...(needListings ? { listings: data.listingRows } : {}),
          ...(needCases ? { cases: data.caseRows } : {}),
        },
        null,
        2
      ),
    };
  }

  const fmtDate = (d: Date | null) =>
    d ? formatJalaliDateTime(d, { includeTime: true }) : "";

  if (params.dataset === "customers") {
    return {
      contentType: "text/csv; charset=utf-8",
      filename: `aliabadmelk-customers-${stamp}.csv`,
      body: buildCsvDocument(
        [
          "شناسه",
          "نام و نام خانوادگی",
          "موبایل",
          "منبع",
          "حداقل بودجه (تومان)",
          "حداکثر بودجه (تومان)",
          "حداکثر اجاره (تومان)",
          "حداقل متراژ",
          "حداکثر متراژ",
          "عدم دریافت پیامک",
          "وضعیت پیگیری",
          "یادداشت داخلی",
          "تاریخ ثبت (شمسی)",
          "تاریخ بایگانی",
        ],
        data.customerRows.map((r) => [
          r.id,
          r.fullName,
          r.phone,
          r.source,
          r.minBudgetToman,
          r.maxBudgetToman,
          r.maxRentToman,
          r.minAreaSqm,
          r.maxAreaSqm,
          r.smsOptOut ? "بله" : "خیر",
          r.followUpStatus,
          r.internalNotes,
          fmtDate(r.createdAt),
          fmtDate(r.archivedAt),
        ])
      ),
    };
  }

  if (params.dataset === "listings") {
    return {
      contentType: "text/csv; charset=utf-8",
      filename: `aliabadmelk-listings-${stamp}.csv`,
      body: buildCsvDocument(
        [
          "شناسه",
          "کد فایل",
          "عنوان",
          "نوع معامله",
          "نوع ملک",
          "موقعیت",
          "وضعیت",
          "متراژ",
          "اتاق",
          "وضعیت سند",
          "قیمت کل (تومان)",
          "رهن (تومان)",
          "اجاره ماهانه (تومان)",
          "توضیحات",
          "انتشار عمومی",
          "وضعیت تأیید عمومی",
          "تاریخ ثبت (شمسی)",
          "تاریخ بایگانی",
        ],
        data.listingRows.map((r) => [
          r.id,
          r.fileCode,
          r.title,
          r.dealType,
          r.propertyType,
          r.location,
          r.status,
          r.areaSqm,
          r.rooms,
          r.deedStatus,
          r.priceTotalToman,
          r.depositToman,
          r.monthlyRentToman,
          r.description,
          r.isPubliclyListed ? "بله" : "خیر",
          r.publicApprovalStatus,
          fmtDate(r.createdAt),
          fmtDate(r.archivedAt),
        ])
      ),
    };
  }

  if (params.dataset === "cases") {
    return {
      contentType: "text/csv; charset=utf-8",
      filename: `aliabadmelk-cases-${stamp}.csv`,
      body: buildCsvDocument(
        [
          "شناسه",
          "کد پیگیری",
          "نوع",
          "عنوان",
          "وضعیت",
          "متراژ",
          "قیمت کل (تومان)",
          "رهن (تومان)",
          "اجاره ماهانه (تومان)",
          "مدت رسیدگی",
          "تاریخ دریافت (شمسی)",
          "تاریخ پاسخ دفتر",
          "پایان مهلت رسیدگی",
          "تاریخ ایجاد",
        ],
        data.caseRows.map((r) => [
          r.id,
          r.trackingCode,
          r.kind,
          r.title,
          r.status,
          r.areaSqm,
          r.priceTotalToman,
          r.depositToman,
          r.monthlyRentToman,
          r.selectedDuration,
          fmtDate(r.requestReceivedAt),
          fmtDate(r.officeRespondedAt),
          fmtDate(r.handlingExpiresAt),
          fmtDate(r.createdAt),
        ])
      ),
    };
  }

  const err = new Error("برای خروجی کامل (all) از فرمت json استفاده کنید.") as Error & {
    status?: number;
  };
  err.status = 400;
  throw err;
}
