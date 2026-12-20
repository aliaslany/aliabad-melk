import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import { dealTypes, featureDefinitions, locations, propertyTypes } from "@/db/schema";
import { sanitizeSlug } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";

export const createPropertyTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,40}$/, "کد باید شامل حروف بزرگ انگلیسی، عدد یا _ باشد."),
  nameFa: z.string().trim().min(2).max(80),
  category: z.enum([
    "RESIDENTIAL",
    "LAND",
    "COMMERCIAL",
    "INDUSTRIAL",
    "AGRICULTURAL",
    "OTHER",
  ]),
  sortOrder: z.number().int().min(0).max(999).default(50),
});

export const createLocationSchema = z.object({
  slug: z.string().trim().min(2).max(80),
  nameFa: z.string().trim().min(2).max(120),
  kind: z.enum(["PROVINCE", "COUNTY", "CITY", "NEIGHBORHOOD", "VILLAGE", "SUMMER_AREA"]),
  parentId: z.string().uuid().optional().nullable(),
  sortOrder: z.number().int().min(0).max(999).default(50),
});

export async function getCatalogSnapshot(db: AppDatabase) {
  const [locs, deals, props, features] = await Promise.all([
    db.select().from(locations).orderBy(asc(locations.sortOrder), asc(locations.nameFa)),
    db.select().from(dealTypes).orderBy(asc(dealTypes.sortOrder), asc(dealTypes.nameFa)),
    db.select().from(propertyTypes).orderBy(asc(propertyTypes.sortOrder), asc(propertyTypes.nameFa)),
    db
      .select()
      .from(featureDefinitions)
      .orderBy(asc(featureDefinitions.sortOrder), asc(featureDefinitions.nameFa)),
  ]);
  return { locations: locs, dealTypes: deals, propertyTypes: props, features };
}

export async function createPropertyType(
  db: AppDatabase,
  params: {
    input: z.infer<typeof createPropertyTypeSchema>;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select({ id: propertyTypes.id })
    .from(propertyTypes)
    .where(eq(propertyTypes.code, params.input.code))
    .limit(1);
  if (existing) {
    const err = new Error("این کد نوع ملک قبلاً ثبت شده است.") as Error & { status?: number };
    err.status = 409;
    throw err;
  }

  const [created] = await db.insert(propertyTypes).values(params.input).returning();
  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "PROPERTY_TYPE_CREATED",
    entityType: "property_type",
    entityId: created!.id,
    diff: { after: created },
    ipAddress: params.ipAddress ?? null,
  });
  return created!;
}

export async function togglePropertyTypeActive(
  db: AppDatabase,
  params: {
    id: string;
    isActive: boolean;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [updated] = await db
    .update(propertyTypes)
    .set({ isActive: params.isActive })
    .where(eq(propertyTypes.id, params.id))
    .returning();
  if (!updated) {
    const err = new Error("نوع ملک یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }
  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "PROPERTY_TYPE_TOGGLED",
    entityType: "property_type",
    entityId: updated.id,
    diff: { isActive: updated.isActive },
    ipAddress: params.ipAddress ?? null,
  });
  return updated;
}

export async function createLocation(
  db: AppDatabase,
  params: {
    input: z.infer<typeof createLocationSchema>;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const slug = sanitizeSlug(params.input.slug);
  const [existing] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(eq(locations.slug, slug))
    .limit(1);
  if (existing) {
    const err = new Error("این شناسه موقعیت قبلاً ثبت شده است.") as Error & { status?: number };
    err.status = 409;
    throw err;
  }
  const [created] = await db
    .insert(locations)
    .values({ ...params.input, slug, parentId: params.input.parentId ?? null })
    .returning();
  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "LOCATION_CREATED",
    entityType: "location",
    entityId: created!.id,
    diff: { after: created },
    ipAddress: params.ipAddress ?? null,
  });
  return created!;
}
