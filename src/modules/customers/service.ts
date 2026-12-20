import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { agencyCustomers, consentRecords } from "@/db/schema";
import { normalizeIranMobile } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";

export const customerSourceValues = [
  "WALK_IN",
  "PHONE",
  "DIVAR",
  "INSTAGRAM",
  "ALIABAD_MELK_SITE",
  "REFERRAL",
  "MESSENGER",
  "OTHER",
] as const;

export const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(10).max(20),
  source: z.enum(customerSourceValues).default("WALK_IN"),
  desiredDealTypeId: z.string().uuid().optional().nullable(),
  desiredPropertyTypeId: z.string().uuid().optional().nullable(),
  desiredLocationIds: z.array(z.string().uuid()).optional().default([]),
  minBudgetToman: z.number().int().min(0).optional().nullable(),
  maxBudgetToman: z.number().int().min(0).optional().nullable(),
  minRentToman: z.number().int().min(0).optional().nullable(),
  maxRentToman: z.number().int().min(0).optional().nullable(),
  minAreaSqm: z.number().int().min(0).optional().nullable(),
  maxAreaSqm: z.number().int().min(0).optional().nullable(),
  internalNotes: z.string().trim().max(1000).optional().nullable(),
  smsOptOut: z.boolean().optional().default(false),
});

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  followUpStatus: z.string().trim().max(40).optional(),
  archived: z.boolean().optional(),
});

export async function createAgencyCustomer(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.input<typeof createCustomerSchema>;
    ipAddress?: string | null;
  }
) {
  const phone = normalizeIranMobile(params.input.phone);
  if (!phone) {
    const err = new Error("شماره تماس مشتری معتبر نیست.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  return withDbContext(db, params.ctx, async (tx) => {
    const [created] = await tx
      .insert(agencyCustomers)
      .values({
        agencyId: params.agencyId,
        fullName: params.input.fullName,
        phone,
        source: params.input.source ?? "WALK_IN",
        desiredDealTypeId: params.input.desiredDealTypeId ?? null,
        desiredPropertyTypeId: params.input.desiredPropertyTypeId ?? null,
        desiredLocationIdsJson: params.input.desiredLocationIds ?? [],
        minBudgetToman: params.input.minBudgetToman ?? null,
        maxBudgetToman: params.input.maxBudgetToman ?? null,
        minRentToman: params.input.minRentToman ?? null,
        maxRentToman: params.input.maxRentToman ?? null,
        minAreaSqm: params.input.minAreaSqm ?? null,
        maxAreaSqm: params.input.maxAreaSqm ?? null,
        internalNotes: params.input.internalNotes ?? null,
        smsOptOut: params.input.smsOptOut ?? false,
      })
      .returning();

    await tx.insert(consentRecords).values({
      agencyId: params.agencyId,
      phone,
      consentType: "SMS_PROMOTIONAL",
      granted: !params.input.smsOptOut,
      ipAddress: params.ipAddress ?? null,
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "CUSTOMER_CREATED",
      entityType: "agency_customer",
      entityId: created!.id,
      ipAddress: params.ipAddress ?? null,
    });

    return created!;
  });
}

export async function listAgencyCustomers(
  db: AppDatabase,
  ctx: DbContext,
  options?: { includeArchived?: boolean }
) {
  return withDbContext(db, ctx, async (tx) => {
    return tx
      .select()
      .from(agencyCustomers)
      .where(options?.includeArchived ? undefined : isNull(agencyCustomers.archivedAt))
      .orderBy(desc(agencyCustomers.createdAt));
  });
}

export async function updateAgencyCustomer(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    customerId: string;
    input: z.infer<typeof updateCustomerSchema>;
    ipAddress?: string | null;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(agencyCustomers)
      .where(
        and(
          eq(agencyCustomers.id, params.customerId),
          eq(agencyCustomers.agencyId, params.agencyId)
        )
      )
      .limit(1);
    if (!existing) return null;

    const nextPhone = params.input.phone
      ? normalizeIranMobile(params.input.phone) ?? existing.phone
      : existing.phone;

    const [updated] = await tx
      .update(agencyCustomers)
      .set({
        fullName: params.input.fullName ?? existing.fullName,
        phone: nextPhone,
        source: params.input.source ?? existing.source,
        followUpStatus: params.input.followUpStatus ?? existing.followUpStatus,
        smsOptOut: params.input.smsOptOut ?? existing.smsOptOut,
        internalNotes:
          params.input.internalNotes !== undefined
            ? params.input.internalNotes
            : existing.internalNotes,
        archivedAt:
          params.input.archived === true ? new Date() : existing.archivedAt,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(agencyCustomers.id, params.customerId),
          eq(agencyCustomers.agencyId, params.agencyId)
        )
      )
      .returning();

    if (params.input.smsOptOut !== undefined && params.input.smsOptOut !== existing.smsOptOut) {
      await tx.insert(consentRecords).values({
        agencyId: params.agencyId,
        phone: nextPhone,
        consentType: "SMS_PROMOTIONAL",
        granted: !params.input.smsOptOut,
        ipAddress: params.ipAddress ?? null,
      });
    }

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: params.input.archived ? "CUSTOMER_ARCHIVED" : "CUSTOMER_UPDATED",
      entityType: "agency_customer",
      entityId: params.customerId,
      ipAddress: params.ipAddress ?? null,
    });

    return updated!;
  });
}
