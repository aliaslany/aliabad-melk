import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { properties, propertyOwners } from "@/db/schema";
import { decryptSensitiveField, encryptSensitiveField } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { normalizeIranMobile } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";

export const createPropertySchema = z.object({
  propertyTypeId: z.string().uuid(),
  locationId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  areaSqm: z.number().int().positive().max(10_000_000).optional().nullable(),
  landAreaSqm: z.number().int().positive().max(50_000_000).optional().nullable(),
  frontageMeters: z.number().positive().max(10_000).optional().nullable(),
  rooms: z.number().int().min(0).max(50).optional().nullable(),
  floorNumber: z.number().int().min(-5).max(150).optional().nullable(),
  totalFloors: z.number().int().min(1).max(150).optional().nullable(),
  buildYearJalali: z.number().int().min(1300).max(1450).optional().nullable(),
  zoningStatus: z.string().trim().max(120).optional().nullable(),
  deedStatus: z.string().trim().max(120).optional().nullable(),
  deedNumber: z.string().trim().max(120).optional().nullable(),
  exactAddress: z.string().trim().max(400).optional().nullable(),
  extraSpecs: z.record(z.unknown()).optional(),
  owner: z
    .object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(10).max(20),
      nationalId: z.string().trim().max(20).optional().nullable(),
      notesInternal: z.string().trim().max(500).optional().nullable(),
    })
    .optional(),
});

function maybeEncrypt(value: string | null | undefined): string | null {
  if (!value) return null;
  const env = getEnv();
  if (env.DATA_ENCRYPTION_KEY && env.DATA_ENCRYPTION_KEY.length === 64) {
    return encryptSensitiveField(value, env.DATA_ENCRYPTION_KEY);
  }
  if (env.NODE_ENV === "production") {
    throw new Error("DATA_ENCRYPTION_KEY is required in production.");
  }
  return `dev-plain:${value}`;
}

export function maybeDecrypt(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("dev-plain:")) return value.slice("dev-plain:".length);
  const env = getEnv();
  if (env.DATA_ENCRYPTION_KEY && env.DATA_ENCRYPTION_KEY.length === 64 && value.startsWith("v1:")) {
    return decryptSensitiveField(value, env.DATA_ENCRYPTION_KEY);
  }
  return null;
}

export async function createProperty(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createPropertySchema>;
    ipAddress?: string | null;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [prop] = await tx
      .insert(properties)
      .values({
        agencyId: params.agencyId,
        propertyTypeId: params.input.propertyTypeId,
        locationId: params.input.locationId,
        title: params.input.title,
        areaSqm: params.input.areaSqm ?? null,
        landAreaSqm: params.input.landAreaSqm ?? null,
        frontageMeters: params.input.frontageMeters ?? null,
        rooms: params.input.rooms ?? null,
        floorNumber: params.input.floorNumber ?? null,
        totalFloors: params.input.totalFloors ?? null,
        buildYearJalali: params.input.buildYearJalali ?? null,
        zoningStatus: params.input.zoningStatus ?? null,
        deedStatus: params.input.deedStatus ?? null,
        deedNumberEncrypted: maybeEncrypt(params.input.deedNumber),
        exactAddressEncrypted: maybeEncrypt(params.input.exactAddress),
        extraSpecsJson: params.input.extraSpecs ?? {},
        createdByUserId: params.actorUserId,
      })
      .returning();

    if (params.input.owner) {
      const normalized = normalizeIranMobile(params.input.owner.phone) ?? params.input.owner.phone;
      await tx.insert(propertyOwners).values({
        agencyId: params.agencyId,
        propertyId: prop!.id,
        fullName: params.input.owner.fullName,
        phoneEncrypted: maybeEncrypt(normalized) ?? "",
        nationalIdEncrypted: maybeEncrypt(params.input.owner.nationalId),
        notesInternal: params.input.owner.notesInternal ?? null,
      });
    }

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "PROPERTY_CREATED",
      entityType: "property",
      entityId: prop!.id,
      diff: { title: prop!.title },
      ipAddress: params.ipAddress ?? null,
    });

    return prop!;
  });
}

export async function listAgencyProperties(db: AppDatabase, ctx: DbContext) {
  return withDbContext(db, ctx, async (tx) => {
    return tx
      .select({
        id: properties.id,
        title: properties.title,
        propertyTypeId: properties.propertyTypeId,
        locationId: properties.locationId,
        areaSqm: properties.areaSqm,
        landAreaSqm: properties.landAreaSqm,
        rooms: properties.rooms,
        deedStatus: properties.deedStatus,
        createdAt: properties.createdAt,
      })
      .from(properties)
      .where(isNull(properties.archivedAt))
      .orderBy(desc(properties.createdAt));
  });
}

export async function archiveProperty(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    propertyId: string;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [updated] = await tx
      .update(properties)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(properties.id, params.propertyId), eq(properties.agencyId, params.agencyId)))
      .returning({ id: properties.id, archivedAt: properties.archivedAt });
    return updated ?? null;
  });
}
