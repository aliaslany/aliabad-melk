import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  agencySettings,
  roles,
  userRoles,
} from "@/db/schema";
import { encryptSensitiveField } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { sanitizeSlug } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";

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
    .select({
      id: agencies.id,
      slug: agencies.slug,
      nameFa: agencies.nameFa,
      isCentralDefault: agencies.isCentralDefault,
      publicPhone: agencies.publicPhone,
      publicAddress: agencies.publicAddress,
      publicBio: agencies.publicBio,
    })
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
    .select({
      id: agencies.id,
      slug: agencies.slug,
      nameFa: agencies.nameFa,
      isCentralDefault: agencies.isCentralDefault,
      publicPhone: agencies.publicPhone,
      publicAddress: agencies.publicAddress,
      publicBio: agencies.publicBio,
    })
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

export async function applyForAgency(
  db: AppDatabase,
  params: {
    applicantUserId: string;
    input: z.infer<typeof agencyApplicationSchema>;
    ipAddress?: string | null;
  }
) {
  const slug = sanitizeSlug(params.input.slug);
  if (slug.length < 3) {
    const err = new Error("شناسه لینک اختصاصی دفتر معتبر نیست (فقط حروف انگلیسی، عدد و خط تیره).") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const [existing] = await db
    .select({ id: agencies.id })
    .from(agencies)
    .where(eq(agencies.slug, slug))
    .limit(1);
  if (existing) {
    const err = new Error("این شناسه لینک قبلاً ثبت شده است.") as Error & { status?: number };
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
