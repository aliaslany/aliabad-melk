import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  agencySettings,
  agencySlugHistory,
  dealTypes,
  listings,
  locations,
  properties,
  propertyTypes,
  roles,
  userRoles,
  users,
} from "@/db/schema";
import { encryptSensitiveField } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { sanitizeSlug } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";
import { createNotification } from "@/modules/notifications/service";

const safePublicUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) =>
      v === "" ||
      (v.startsWith("/") && !v.startsWith("//")) ||
      v.startsWith("https://") ||
      v.startsWith("http://"),
    "نشانی تصویر باید با https:// یا / شروع شود."
  )
  .optional()
  .nullable();

export const agencyApplicationSchema = z.object({
  nameFa: z.string().trim().min(2, "نام دفتر حداقل ۲ کاراکتر باشد.").max(120),
  slug: z.string().trim().min(3, "شناسه لینک حداقل ۳ کاراکتر باشد.").max(64),
  managerName: z.string().trim().min(2).max(120),
  publicPhone: z.string().trim().max(32).optional(),
  publicAddress: z.string().trim().max(300).optional(),
  publicBio: z.string().trim().max(600).optional(),
  licenseNumber: z.string().trim().max(80).optional(),
});

export type PublicAgencyDto = {
  id: string;
  slug: string;
  nameFa: string;
  isCentralDefault: boolean;
  publicPhone: string | null;
  publicAddress: string | null;
  publicBio: string | null;
  publicLogoUrl: string | null;
  publicBannerUrl: string | null;
  workingHoursFa: string | null;
  latitude: number | null;
  longitude: number | null;
  showConsultantsPublicly: boolean;
};

export type PublicAgencyListingDto = {
  id: string;
  fileCode: string;
  title: string;
  dealTypeNameFa: string;
  propertyTypeNameFa: string;
  locationNameFa: string;
  areaSqm: number | null;
  rooms: number | null;
  priceTotalToman: number | null;
  depositToman: number | null;
  monthlyRentToman: number | null;
  description: string | null;
};

const PUBLIC_AGENCY_COLUMNS = {
  id: agencies.id,
  slug: agencies.slug,
  nameFa: agencies.nameFa,
  isCentralDefault: agencies.isCentralDefault,
  publicPhone: agencies.publicPhone,
  publicAddress: agencies.publicAddress,
  publicBio: agencies.publicBio,
  publicLogoUrl: agencies.publicLogoUrl,
  publicBannerUrl: agencies.publicBannerUrl,
  workingHoursFa: agencies.workingHoursFa,
  latitude: agencies.latitude,
  longitude: agencies.longitude,
  showConsultantsPublicly: agencies.showConsultantsPublicly,
};

/**
 * Returns ONLY approved & publicly published agencies with strictly public-safe fields.
 * Never returns encrypted licenses, verification docs, or private data.
 * «علی‌آباد ملک» (`isCentralDefault = true`) always appears first.
 */
export async function listPublishedAgencies(
  db: AppDatabase
): Promise<PublicAgencyDto[]> {
  return db
    .select(PUBLIC_AGENCY_COLUMNS)
    .from(agencies)
    .where(
      and(
        eq(agencies.status, "APPROVED"),
        eq(agencies.isPublishedPublicly, true)
      )
    )
    .orderBy(desc(agencies.isCentralDefault), agencies.nameFa);
}

export async function getPublishedAgencyBySlug(
  db: AppDatabase,
  rawSlug: string
): Promise<PublicAgencyDto | null> {
  const slug = sanitizeSlug(rawSlug);
  if (!slug) return null;

  const [agency] = await db
    .select(PUBLIC_AGENCY_COLUMNS)
    .from(agencies)
    .where(
      and(
        eq(agencies.slug, slug),
        eq(agencies.status, "APPROVED"),
        eq(agencies.isPublishedPublicly, true)
      )
    )
    .limit(1);

  return agency ?? null;
}

/**
 * Resolves a published agency by current slug OR permanent historical slug.
 * Historical slugs never get recycled and always redirect permanently to the current slug.
 */
export async function getPublishedAgencyBySlugOrRedirect(
  db: AppDatabase,
  rawSlug: string
): Promise<{ agency: PublicAgencyDto; redirectedFromSlug: string | null } | null> {
  const slug = sanitizeSlug(rawSlug);
  if (!slug) return null;

  const direct = await getPublishedAgencyBySlug(db, slug);
  if (direct) return { agency: direct, redirectedFromSlug: null };

  const [hist] = await db
    .select({ agencyId: agencySlugHistory.agencyId, oldSlug: agencySlugHistory.oldSlug })
    .from(agencySlugHistory)
    .where(eq(agencySlugHistory.oldSlug, slug))
    .limit(1);
  if (!hist) return null;

  const [agency] = await db
    .select(PUBLIC_AGENCY_COLUMNS)
    .from(agencies)
    .where(
      and(
        eq(agencies.id, hist.agencyId),
        eq(agencies.status, "APPROVED"),
        eq(agencies.isPublishedPublicly, true)
      )
    )
    .limit(1);
  if (!agency) return null;

  return { agency, redirectedFromSlug: hist.oldSlug };
}

export async function listPublicAgencyConsultants(
  db: AppDatabase,
  agencyId: string
): Promise<Array<{ displayName: string; titleFa: string | null }>> {
  const rows = await db
    .select({
      fullName: users.fullName,
      firstName: users.firstName,
      lastName: users.lastName,
      titleFa: agencyMembers.titleFa,
      role: agencyMembers.role,
    })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(and(eq(agencyMembers.agencyId, agencyId), eq(agencyMembers.isActive, true)));

  return rows.map((r) => ({
    displayName:
      r.fullName?.trim() ||
      [r.firstName, r.lastName].filter(Boolean).join(" ").trim() ||
      (r.role === "AGENCY_MANAGER" ? "مدیر دفتر" : "مشاور"),
    titleFa: r.titleFa ?? (r.role === "AGENCY_MANAGER" ? "مدیر دفتر" : "مشاور املاک"),
  }));
}

/**
 * STRICT ALLOW-LIST public listings query.
 * Double-gated: agency requested (`isPubliclyListed = true`) AND Central Admin approved (`publicApprovalStatus = 'APPROVED'`).
 * NEVER exposes exact coordinates, owner info, deed numbers, internal notes, or private CRM fields.
 */
export async function listPublicAgencyListings(
  db: AppDatabase,
  agencyId: string
): Promise<PublicAgencyListingDto[]> {
  return withDbContext(db, { isSystemJob: true }, async (tx) => {
    const rows = await tx
      .select({
        id: listings.id,
        fileCode: listings.fileCode,
        title: properties.title,
        dealTypeNameFa: dealTypes.nameFa,
        propertyTypeNameFa: propertyTypes.nameFa,
        locationNameFa: locations.nameFa,
        areaSqm: properties.areaSqm,
        rooms: properties.rooms,
        priceTotalToman: listings.priceTotalToman,
        depositToman: listings.depositToman,
        monthlyRentToman: listings.monthlyRentToman,
        description: listings.description,
      })
      .from(listings)
      .innerJoin(properties, eq(listings.propertyId, properties.id))
      .innerJoin(locations, eq(properties.locationId, locations.id))
      .innerJoin(propertyTypes, eq(properties.propertyTypeId, propertyTypes.id))
      .innerJoin(dealTypes, eq(listings.dealTypeId, dealTypes.id))
      .where(
        and(
          eq(listings.agencyId, agencyId),
          eq(listings.status, "ACTIVE"),
          eq(listings.isActive, true),
          isNull(listings.archivedAt),
          eq(listings.isPubliclyListed, true),
          eq(listings.publicApprovalStatus, "APPROVED")
        )
      )
      .orderBy(desc(listings.publicApprovedAt), desc(listings.createdAt))
      .limit(24);

    return rows.map((r) => ({
      ...r,
      description: r.description ? r.description.slice(0, 280) : null,
    }));
  });
}

const SLUG_FORMAT_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

function validateNormalizedSlug(rawSlug: string): string {
  const slug = rawSlug.trim().toLowerCase();
  if (!SLUG_FORMAT_RE.test(slug)) {
    const err = new Error(
      "شناسه لینک معتبر نیست (۳ تا ۶۴ کاراکتر انگلیسی یا عدد، با شروع و پایان غیر از خط تیره)."
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }
  return slug;
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export async function applyForAgency(
  db: AppDatabase,
  params: {
    applicantUserId: string;
    input: z.infer<typeof agencyApplicationSchema>;
    ipAddress?: string | null;
  }
) {
  const slug = validateNormalizedSlug(params.input.slug);

  const [existing] = await db
    .select({ id: agencies.id })
    .from(agencies)
    .where(eq(agencies.slug, slug))
    .limit(1);
  const [historical] = await db
    .select({ id: agencySlugHistory.id })
    .from(agencySlugHistory)
    .where(eq(agencySlugHistory.oldSlug, slug))
    .limit(1);
  if (existing || historical) {
    const err = new Error("این شناسه لینک قبلاً ثبت یا رزرو شده است.") as Error & { status?: number };
    err.status = 409;
    throw err;
  }

  const env = getEnv();
  let licenseEncrypted: string | null = null;
  if (params.input.licenseNumber) {
    if (env.DATA_ENCRYPTION_KEY && env.DATA_ENCRYPTION_KEY.length === 64) {
      licenseEncrypted = encryptSensitiveField(
        params.input.licenseNumber,
        env.DATA_ENCRYPTION_KEY
      );
    } else if (env.NODE_ENV === "production") {
      throw new Error("DATA_ENCRYPTION_KEY is required in production to store license numbers.");
    } else {
      // Ephemeral fallback marker strictly for unconfigured local dev
      licenseEncrypted = `dev-unencrypted:${params.input.licenseNumber}`;
    }
  }

  const created = await db.transaction(async (tx) => {
    const [agency] = await tx
      .insert(agencies)
      .values({
        slug,
        nameFa: params.input.nameFa,
        managerName: params.input.managerName,
        status: "PENDING_VERIFICATION",
        isCentralDefault: false,
        isPublishedPublicly: false,
        publicPhone: params.input.publicPhone ?? null,
        publicAddress: params.input.publicAddress ?? null,
        publicBio: params.input.publicBio ?? null,
        licenseNumberEncrypted: licenseEncrypted,
        verificationDocsJson: { checklist: {}, notes: null },
      })
      .returning({
        id: agencies.id,
        slug: agencies.slug,
        nameFa: agencies.nameFa,
        status: agencies.status,
      });

    await tx.insert(agencySettings).values({ agencyId: agency!.id });

    await tx.insert(agencyMembers).values({
      agencyId: agency!.id,
      userId: params.applicantUserId,
      role: "AGENCY_MANAGER",
      titleFa: "مدیر دفتر",
      isActive: true,
    });

    const [managerRole] = await tx
      .select()
      .from(roles)
      .where(eq(roles.code, "AGENCY_MANAGER"))
      .limit(1);
    if (managerRole) {
      await tx
        .insert(userRoles)
        .values({
          userId: params.applicantUserId,
          roleId: managerRole.id,
          grantedByUserId: params.applicantUserId,
        })
        .onConflictDoNothing();
    }

    await writeAuditLog(tx, {
      actorUserId: params.applicantUserId,
      agencyId: agency!.id,
      action: "AGENCY_APPLICATION_SUBMITTED",
      entityType: "agency",
      entityId: agency!.id,
      diff: { slug, nameFa: params.input.nameFa },
      ipAddress: params.ipAddress ?? null,
    });

    return agency!;
  });

  return created;
}

export async function listAgenciesForAdmin(db: AppDatabase) {
  return db
    .select({
      id: agencies.id,
      slug: agencies.slug,
      nameFa: agencies.nameFa,
      managerName: agencies.managerName,
      status: agencies.status,
      isCentralDefault: agencies.isCentralDefault,
      isPublishedPublicly: agencies.isPublishedPublicly,
      publicPhone: agencies.publicPhone,
      publicAddress: agencies.publicAddress,
      hasLicense: agencies.licenseNumberEncrypted,
      verificationDocsJson: agencies.verificationDocsJson,
      verifiedAt: agencies.verifiedAt,
      createdAt: agencies.createdAt,
    })
    .from(agencies)
    .orderBy(desc(agencies.isCentralDefault), desc(agencies.createdAt))
    .then((rows) =>
      rows.map(({ hasLicense, ...rest }) => ({
        ...rest,
        hasLicenseOnFile: Boolean(hasLicense),
      }))
    );
}

export const reviewAgencySchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "SUSPENDED", "PENDING_VERIFICATION"]),
  isPublishedPublicly: z.boolean().optional(),
  checklist: z.record(z.boolean()).optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function reviewAgencyVerification(
  db: AppDatabase,
  params: {
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof reviewAgencySchema>;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(agencies)
    .where(eq(agencies.id, params.agencyId))
    .limit(1);

  if (!existing) {
    const err = new Error("دفتر املاک یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  if (existing.isCentralDefault && params.input.status !== "APPROVED") {
    const err = new Error("امکان تعلیق یا رد دفتر مرکزی «علی‌آباد ملک» وجود ندارد.") as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const nextPublished =
    params.input.status === "APPROVED"
      ? (params.input.isPublishedPublicly ?? existing.isPublishedPublicly)
      : false;

  const existingMeta = (existing.verificationDocsJson ?? {}) as Record<string, unknown>;
  const existingChecklist = (existingMeta.checklist ?? {}) as Record<string, boolean>;

  const [updated] = await db
    .update(agencies)
    .set({
      status: params.input.status,
      isPublishedPublicly: nextPublished,
      verifiedAt:
        params.input.status === "APPROVED"
          ? existing.verifiedAt ?? new Date()
          : existing.verifiedAt,
      verifiedByUserId:
        params.input.status === "APPROVED"
          ? params.actorUserId
          : existing.verifiedByUserId,
      verificationDocsJson: {
        ...existingMeta,
        checklist: { ...existingChecklist, ...(params.input.checklist ?? {}) },
        notes: params.input.notes ?? existingMeta.notes ?? null,
      },
      updatedAt: new Date(),
    })
    .where(eq(agencies.id, params.agencyId))
    .returning({
      id: agencies.id,
      slug: agencies.slug,
      nameFa: agencies.nameFa,
      status: agencies.status,
      isPublishedPublicly: agencies.isPublishedPublicly,
      verifiedAt: agencies.verifiedAt,
      verificationDocsJson: agencies.verificationDocsJson,
    });

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    agencyId: params.agencyId,
    action: "AGENCY_VERIFICATION_UPDATED",
    entityType: "agency",
    entityId: params.agencyId,
    reason: params.input.notes ?? null,
    diff: {
      before: {
        status: existing.status,
        isPublishedPublicly: existing.isPublishedPublicly,
      },
      after: {
        status: updated!.status,
        isPublishedPublicly: updated!.isPublishedPublicly,
      },
    },
    ipAddress: params.ipAddress ?? null,
  });

  return updated!;
}

export const updateAgencyPublicProfileSchema = z
  .object({
    publicPhone: z.string().trim().max(32).optional().nullable(),
    publicAddress: z.string().trim().max(300).optional().nullable(),
    publicBio: z.string().trim().max(800).optional().nullable(),
    publicLogoUrl: safePublicUrlSchema,
    publicBannerUrl: safePublicUrlSchema,
    workingHoursFa: z.string().trim().max(200).optional().nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    showConsultantsPublicly: z.boolean().optional(),
  })
  .refine(
    (v) =>
      (v.latitude === undefined && v.longitude === undefined) ||
      (v.latitude == null) === (v.longitude == null),
    {
      message: "عرض و طول جغرافیایی باید هر دو ثبت یا هر دو خالی باشند.",
      path: ["latitude"],
    }
  );

export async function updateAgencyPublicProfile(
  db: AppDatabase,
  params: {
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof updateAgencyPublicProfileSchema>;
    ipAddress?: string | null;
  }
) {
  const [updated] = await db
    .update(agencies)
    .set({
      ...(params.input.publicPhone !== undefined
        ? { publicPhone: params.input.publicPhone || null }
        : {}),
      ...(params.input.publicAddress !== undefined
        ? { publicAddress: params.input.publicAddress || null }
        : {}),
      ...(params.input.publicBio !== undefined
        ? { publicBio: params.input.publicBio || null }
        : {}),
      ...(params.input.publicLogoUrl !== undefined
        ? { publicLogoUrl: params.input.publicLogoUrl || null }
        : {}),
      ...(params.input.publicBannerUrl !== undefined
        ? { publicBannerUrl: params.input.publicBannerUrl || null }
        : {}),
      ...(params.input.workingHoursFa !== undefined
        ? { workingHoursFa: params.input.workingHoursFa || null }
        : {}),
      ...(params.input.latitude !== undefined ? { latitude: params.input.latitude } : {}),
      ...(params.input.longitude !== undefined ? { longitude: params.input.longitude } : {}),
      ...(params.input.showConsultantsPublicly !== undefined
        ? { showConsultantsPublicly: params.input.showConsultantsPublicly }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(agencies.id, params.agencyId))
    .returning(PUBLIC_AGENCY_COLUMNS);

  if (!updated) {
    const err = new Error("دفتر املاک یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    agencyId: params.agencyId,
    action: "AGENCY_PUBLIC_PROFILE_UPDATED",
    entityType: "agency",
    entityId: params.agencyId,
    ipAddress: params.ipAddress ?? null,
  });

  return updated;
}

export async function changeAgencySlug(
  db: AppDatabase,
  params: {
    agencyId: string;
    newSlug: string;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const nextSlug = validateNormalizedSlug(params.newSlug);

  try {
  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: agencies.id, slug: agencies.slug, nameFa: agencies.nameFa })
      .from(agencies)
      .where(eq(agencies.id, params.agencyId))
      .limit(1);
    if (!existing) {
      const err = new Error("دفتر املاک یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    if (existing.slug === nextSlug) {
      return existing;
    }

    const [takenAgency] = await tx
      .select({ id: agencies.id })
      .from(agencies)
      .where(eq(agencies.slug, nextSlug))
      .limit(1);
    const [takenHistory] = await tx
      .select({ id: agencySlugHistory.id })
      .from(agencySlugHistory)
      .where(eq(agencySlugHistory.oldSlug, nextSlug))
      .limit(1);
    if (takenAgency || takenHistory) {
      const err = new Error(
        "این شناسه قبلاً استفاده شده و برای حفظ اعتبار کدهای QR قابل بازاستفاده نیست."
      ) as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    await tx.insert(agencySlugHistory).values({
      agencyId: existing.id,
      oldSlug: existing.slug,
      changedByUserId: params.actorUserId,
    });

    const [updated] = await tx
      .update(agencies)
      .set({ slug: nextSlug, updatedAt: new Date() })
      .where(eq(agencies.id, existing.id))
      .returning({ id: agencies.id, slug: agencies.slug, nameFa: agencies.nameFa });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: existing.id,
      action: "AGENCY_SLUG_CHANGED",
      entityType: "agency",
      entityId: existing.id,
      diff: { before: { slug: existing.slug }, after: { slug: nextSlug } },
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const conflict = new Error(
        "این شناسه قبلاً استفاده شده و برای حفظ اعتبار کدهای QR قابل بازاستفاده نیست."
      ) as Error & { status?: number };
      conflict.status = 409;
      throw conflict;
    }
    throw err;
  }
}

export async function listPendingPublicListingsForAdmin(db: AppDatabase) {
  return withDbContext(db, { isSystemJob: true }, async (tx) => {
    return tx
      .select({
        id: listings.id,
        agencyId: listings.agencyId,
        agencyNameFa: agencies.nameFa,
        agencySlug: agencies.slug,
        fileCode: listings.fileCode,
        title: properties.title,
        dealTypeNameFa: dealTypes.nameFa,
        propertyTypeNameFa: propertyTypes.nameFa,
        locationNameFa: locations.nameFa,
        areaSqm: properties.areaSqm,
        priceTotalToman: listings.priceTotalToman,
        depositToman: listings.depositToman,
        monthlyRentToman: listings.monthlyRentToman,
        publicApprovalStatus: listings.publicApprovalStatus,
        description: listings.description,
      })
      .from(listings)
      .innerJoin(agencies, eq(listings.agencyId, agencies.id))
      .innerJoin(properties, eq(listings.propertyId, properties.id))
      .innerJoin(locations, eq(properties.locationId, locations.id))
      .innerJoin(propertyTypes, eq(properties.propertyTypeId, propertyTypes.id))
      .innerJoin(dealTypes, eq(listings.dealTypeId, dealTypes.id))
      .where(
        and(
          eq(listings.isPubliclyListed, true),
          eq(listings.publicApprovalStatus, "PENDING_ADMIN"),
          isNull(listings.archivedAt)
        )
      )
      .orderBy(desc(listings.updatedAt));
  });
}

export async function reviewPublicListingApproval(
  db: AppDatabase,
  params: {
    listingId: string;
    decision: "APPROVE" | "REJECT";
    reason?: string | null;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const now = new Date();
  const updated = await withDbContext(db, { isSystemJob: true }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(listings)
      .where(eq(listings.id, params.listingId))
      .limit(1);
    if (!existing) {
      const err = new Error("فایل یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    const [row] = await tx
      .update(listings)
      .set({
        isPubliclyListed: params.decision === "APPROVE",
        publicApprovalStatus: params.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        publicApprovedAt: params.decision === "APPROVE" ? now : null,
        publicApprovedByUserId: params.decision === "APPROVE" ? params.actorUserId : null,
        publicRejectionReason: params.decision === "REJECT" ? (params.reason ?? null) : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(listings.id, params.listingId),
          eq(listings.isPubliclyListed, true),
          eq(listings.publicApprovalStatus, "PENDING_ADMIN"),
          eq(listings.status, "ACTIVE"),
          eq(listings.isActive, true),
          isNull(listings.archivedAt)
        )
      )
      .returning();

    if (!row) {
      const err = new Error(
        "وضعیت این فایل تغییر کرده است (ممکن است توسط دفتر لغو، فروخته یا بایگانی شده باشد)."
      ) as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: existing.agencyId,
      action:
        params.decision === "APPROVE"
          ? "LISTING_PUBLIC_APPROVED"
          : "LISTING_PUBLIC_REJECTED",
      entityType: "listing",
      entityId: existing.id,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null,
    });

    return row;
  });

  const managers = await db
    .select({ userId: agencyMembers.userId })
    .from(agencyMembers)
    .where(
      and(
        eq(agencyMembers.agencyId, updated.agencyId),
        eq(agencyMembers.role, "AGENCY_MANAGER"),
        eq(agencyMembers.isActive, true)
      )
    );
  for (const m of managers) {
    await createNotification(db, {
      userId: m.userId,
      agencyId: updated.agencyId,
      kind:
        params.decision === "APPROVE"
          ? "PUBLIC_LISTING_APPROVED"
          : "PUBLIC_LISTING_REJECTED",
      titleFa:
        params.decision === "APPROVE"
          ? "تأیید نمایش عمومی فایل"
          : "رد نمایش عمومی فایل",
      bodyFa:
        params.decision === "APPROVE"
          ? `فایل ${updated.fileCode} در صفحه عمومی دفتر شما منتشر شد.`
          : `درخواست انتشار عمومی فایل ${updated.fileCode} رد شد${params.reason ? `: ${params.reason}` : "."}`,
    });
  }

  return updated;
}
