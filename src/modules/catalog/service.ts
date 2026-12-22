import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import {
  dealTypes,
  featureDefinitions,
  formFieldDefinitions,
  formSchemaRules,
  locations,
  propertyTypes,
} from "@/db/schema";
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
  aliases: z.array(z.string().trim().min(1).max(80)).optional().default([]),
  kind: z.enum(["PROVINCE", "COUNTY", "CITY", "NEIGHBORHOOD", "VILLAGE", "SUMMER_AREA"]),
  parentId: z.string().uuid().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  sortOrder: z.number().int().min(0).max(999).default(50),
});

export const updateLocationSchema = z.object({
  id: z.string().uuid(),
  nameFa: z.string().trim().min(2).max(120).optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const upsertFormRuleSchema = z.object({
  recordKind: z.enum(["PROPERTY_FILE", "CLIENT_REQUEST", "BOTH"]),
  dealTypeCode: z.string().trim().min(1).max(40).default("*"),
  propertyTypeCode: z.string().trim().min(1).max(40).default("*"),
  fieldCode: z.string().trim().min(1).max(60),
  isRequired: z.boolean(),
  conditionJson: z
    .object({
      field: z.string().trim().min(1),
      equals: z.union([z.string(), z.number(), z.boolean()]),
    })
    .nullable()
    .optional(),
  sortOrder: z.number().int().min(0).max(999).default(50),
  isActive: z.boolean().default(true),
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
    .values({
      slug,
      nameFa: params.input.nameFa,
      aliasesJson: params.input.aliases ?? [],
      kind: params.input.kind,
      parentId: params.input.parentId ?? null,
      latitude: params.input.latitude ?? null,
      longitude: params.input.longitude ?? null,
      sortOrder: params.input.sortOrder,
    })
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

export async function updateLocation(
  db: AppDatabase,
  params: {
    input: z.infer<typeof updateLocationSchema>;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(locations)
    .where(eq(locations.id, params.input.id))
    .limit(1);
  if (!existing) {
    const err = new Error("منطقه یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  const [updated] = await db
    .update(locations)
    .set({
      nameFa: params.input.nameFa ?? existing.nameFa,
      aliasesJson: params.input.aliases ?? existing.aliasesJson,
      latitude: params.input.latitude !== undefined ? params.input.latitude : existing.latitude,
      longitude: params.input.longitude !== undefined ? params.input.longitude : existing.longitude,
      isActive: params.input.isActive !== undefined ? params.input.isActive : existing.isActive,
    })
    .where(eq(locations.id, existing.id))
    .returning();

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "LOCATION_UPDATED",
    entityType: "location",
    entityId: existing.id,
    diff: { before: existing, after: updated },
    ipAddress: params.ipAddress ?? null,
  });
  return updated!;
}

export async function listFormSchemaMatrix(db: AppDatabase) {
  const [fields, rules] = await Promise.all([
    db.select().from(formFieldDefinitions).orderBy(asc(formFieldDefinitions.sortOrder)),
    db.select().from(formSchemaRules).orderBy(asc(formSchemaRules.sortOrder)),
  ]);
  return { fields, rules };
}

export async function upsertFormSchemaRule(
  db: AppDatabase,
  params: {
    input: z.infer<typeof upsertFormRuleSchema>;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(formSchemaRules)
    .where(
      and(
        eq(formSchemaRules.recordKind, params.input.recordKind),
        eq(formSchemaRules.dealTypeCode, params.input.dealTypeCode),
        eq(formSchemaRules.propertyTypeCode, params.input.propertyTypeCode),
        eq(formSchemaRules.fieldCode, params.input.fieldCode)
      )
    )
    .limit(1);

  const [row] = existing
    ? await db
        .update(formSchemaRules)
        .set({
          isRequired: params.input.isRequired,
          conditionJson: params.input.conditionJson ?? null,
          sortOrder: params.input.sortOrder,
          isActive: params.input.isActive,
          updatedAt: new Date(),
        })
        .where(eq(formSchemaRules.id, existing.id))
        .returning()
    : await db
        .insert(formSchemaRules)
        .values({
          recordKind: params.input.recordKind,
          dealTypeCode: params.input.dealTypeCode,
          propertyTypeCode: params.input.propertyTypeCode,
          fieldCode: params.input.fieldCode,
          isRequired: params.input.isRequired,
          conditionJson: params.input.conditionJson ?? null,
          sortOrder: params.input.sortOrder,
          isActive: params.input.isActive,
        })
        .returning();

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "FORM_SCHEMA_RULE_UPSERTED",
    entityType: "form_schema_rule",
    entityId: row!.id,
    diff: { after: row },
    ipAddress: params.ipAddress ?? null,
  });

  return row!;
}
