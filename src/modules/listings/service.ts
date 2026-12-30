import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { dealTypes, listings, locations, properties, propertyTypes } from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { createProperty, createPropertySchema } from "@/modules/properties/service";

export const listingStatusValues = [
  "ACTIVE",
  "NEGOTIATING",
  "VISITED",
  "SOLD",
  "RENTED",
  "EXPIRED",
  "ARCHIVED",
  "CANCELLED",
] as const;

export const createListingSchema = z.object({
  // Either link an existing property in the SAME agency OR create a new property atomically
  propertyId: z.string().uuid().optional(),
  newProperty: createPropertySchema.optional(),
  dealTypeId: z.string().uuid(),
  fileCode: z.string().trim().min(1).max(40).optional(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  pricePerSqmToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  paymentTerms: z.string().trim().max(400).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  internalNotes: z.string().trim().max(1000).optional().nullable(),
  responsibleMemberId: z.string().uuid().optional().nullable(),
});

export const updateListingSchema = z.object({
  status: z.enum(listingStatusValues).optional(),
  priceTotalToman: z.number().int().min(0).optional().nullable(),
  depositToman: z.number().int().min(0).optional().nullable(),
  monthlyRentToman: z.number().int().min(0).optional().nullable(),
  paymentTerms: z.string().trim().max(400).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  internalNotes: z.string().trim().max(1000).optional().nullable(),
  isPubliclyListed: z.boolean().optional(),
});

export async function createListing(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createListingSchema>;
    ipAddress?: string | null;
  }
) {
  let propertyId = params.input.propertyId;
  if (!propertyId) {
    if (!params.input.newProperty) {
      const err = new Error("باید یک ملک موجود انتخاب یا ملک جدید ثبت کنید.") as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    }
    const prop = await createProperty(db, {
      ctx: params.ctx,
      agencyId: params.agencyId,
      actorUserId: params.actorUserId,
      input: params.input.newProperty,
      ipAddress: params.ipAddress,
    });
    propertyId = prop.id;
  }

  const fileCode =
    params.input.fileCode ??
    `F-${new Date().getFullYear().toString().slice(-2)}${Math.floor(1000 + Math.random() * 9000)}`;

  return withDbContext(db, params.ctx, async (tx) => {
    const [created] = await tx
      .insert(listings)
      .values({
        agencyId: params.agencyId,
        propertyId,
        fileCode,
        dealTypeId: params.input.dealTypeId,
        priceTotalToman: params.input.priceTotalToman ?? null,
        pricePerSqmToman: params.input.pricePerSqmToman ?? null,
        depositToman: params.input.depositToman ?? null,
        monthlyRentToman: params.input.monthlyRentToman ?? null,
        paymentTerms: params.input.paymentTerms ?? null,
        description: params.input.description ?? null,
        internalNotes: params.input.internalNotes ?? null,
        responsibleMemberId: params.input.responsibleMemberId ?? null,
      })
      .returning();

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "LISTING_CREATED",
      entityType: "listing",
      entityId: created!.id,
      diff: { fileCode, propertyId, status: created!.status },
      ipAddress: params.ipAddress ?? null,
    });

    return created!;
  });
}

export async function listAgencyListings(
  db: AppDatabase,
  ctx: DbContext,
  options?: { includeArchived?: boolean }
) {
  return withDbContext(db, ctx, async (tx) => {
    const rows = await tx
      .select({
        id: listings.id,
        propertyId: listings.propertyId,
        fileCode: listings.fileCode,
        status: listings.status,
        priceTotalToman: listings.priceTotalToman,
        depositToman: listings.depositToman,
        monthlyRentToman: listings.monthlyRentToman,
        description: listings.description,
        isPubliclyListed: listings.isPubliclyListed,
        publicApprovalStatus: listings.publicApprovalStatus,
        publicRejectionReason: listings.publicRejectionReason,
        isActive: listings.isActive,
        archivedAt: listings.archivedAt,
        createdAt: listings.createdAt,
        updatedAt: listings.updatedAt,
        propertyTitle: properties.title,
        areaSqm: properties.areaSqm,
        rooms: properties.rooms,
        deedStatus: properties.deedStatus,
        locationId: properties.locationId,
        locationNameFa: locations.nameFa,
        propertyTypeId: properties.propertyTypeId,
        propertyTypeNameFa: propertyTypes.nameFa,
        dealTypeId: listings.dealTypeId,
        dealTypeNameFa: dealTypes.nameFa,
        dealTypeCode: dealTypes.code,
      })
      .from(listings)
      .innerJoin(properties, eq(listings.propertyId, properties.id))
      .innerJoin(locations, eq(properties.locationId, locations.id))
      .innerJoin(propertyTypes, eq(properties.propertyTypeId, propertyTypes.id))
      .innerJoin(dealTypes, eq(listings.dealTypeId, dealTypes.id))
      .where(options?.includeArchived ? undefined : isNull(listings.archivedAt))
      .orderBy(desc(listings.createdAt));

    return rows;
  });
}

export async function updateListing(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    listingId: string;
    input: z.infer<typeof updateListingSchema>;
    ipAddress?: string | null;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(listings)
      .where(and(eq(listings.id, params.listingId), eq(listings.agencyId, params.agencyId)))
      .limit(1);
    if (!existing) return null;

    const nextStatus = params.input.status ?? existing.status;
    const isArchiving = nextStatus === "ARCHIVED";
    const isInactive = isArchiving || ["SOLD", "RENTED", "EXPIRED", "CANCELLED"].includes(nextStatus);
    let nextPubliclyListed = existing.isPubliclyListed;
    let nextPublicApprovalStatus = existing.publicApprovalStatus;
    let nextPublicRejectionReason = existing.publicRejectionReason;

    if (isInactive) {
      nextPubliclyListed = false;
      nextPublicApprovalStatus = "NONE";
    } else if (params.input.isPubliclyListed === true) {
      if (nextStatus !== "ACTIVE" || !existing.isActive || existing.archivedAt !== null) {
        const err = new Error(
          "تنها فایل‌های با وضعیت «فعال» مجاز به ارسال درخواست نمایش عمومی هستند."
        ) as Error & { status?: number };
        err.status = 400;
        throw err;
      }
      nextPubliclyListed = true;
      nextPublicApprovalStatus =
        existing.publicApprovalStatus === "APPROVED" ? "APPROVED" : "PENDING_ADMIN";
      nextPublicRejectionReason = null;
    } else if (params.input.isPubliclyListed === false) {
      nextPubliclyListed = false;
      nextPublicApprovalStatus = "NONE";
    }

    const [updated] = await tx
      .update(listings)
      .set({
        status: nextStatus,
        priceTotalToman:
          params.input.priceTotalToman !== undefined
            ? params.input.priceTotalToman
            : existing.priceTotalToman,
        depositToman:
          params.input.depositToman !== undefined
            ? params.input.depositToman
            : existing.depositToman,
        monthlyRentToman:
          params.input.monthlyRentToman !== undefined
            ? params.input.monthlyRentToman
            : existing.monthlyRentToman,
        paymentTerms:
          params.input.paymentTerms !== undefined
            ? params.input.paymentTerms
            : existing.paymentTerms,
        description:
          params.input.description !== undefined
            ? params.input.description
            : existing.description,
        internalNotes:
          params.input.internalNotes !== undefined
            ? params.input.internalNotes
            : existing.internalNotes,
        isPubliclyListed: nextPubliclyListed,
        publicApprovalStatus: nextPublicApprovalStatus,
        publicRejectionReason: nextPublicRejectionReason,
        isActive: isArchiving ? false : existing.isActive,
        archivedAt: isArchiving ? new Date() : existing.archivedAt,
        updatedAt: new Date(),
      })
      .where(and(eq(listings.id, params.listingId), eq(listings.agencyId, params.agencyId)))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: isArchiving ? "LISTING_ARCHIVED" : "LISTING_UPDATED",
      entityType: "listing",
      entityId: params.listingId,
      diff: { before: { status: existing.status }, after: { status: updated!.status } },
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
}
