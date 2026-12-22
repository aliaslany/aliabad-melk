import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase } from "@/db";
import { locationRequests, locations, publicRequests, recordLocations } from "@/db/schema";
import { sanitizeSlug } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";

export const createLocationRequestSchema = z.object({
  requestedNameFa: z.string().trim().min(2).max(120),
  suggestedKind: z
    .enum(["NEIGHBORHOOD", "VILLAGE", "SUMMER_AREA", "CITY"])
    .default("NEIGHBORHOOD"),
  parentId: z.string().uuid().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  addressNote: z.string().trim().max(400).optional().nullable(),
});

export const reviewLocationRequestSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  slug: z.string().trim().min(2).max(80).optional(),
  officialNameFa: z.string().trim().min(2).max(120).optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).optional(),
  reviewNote: z.string().trim().max(400).optional(),
});

export async function searchLocationsWithAliases(
  db: AppDatabase,
  query?: string
) {
  const rows = await db.select().from(locations).where(eq(locations.isActive, true));
  const q = query?.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((loc) => {
    if (loc.nameFa.toLowerCase().includes(q)) return true;
    const aliases = Array.isArray(loc.aliasesJson) ? loc.aliasesJson : [];
    return aliases.some((a) => String(a).toLowerCase().includes(q));
  });
}

export async function createLocationRequest(
  db: AppDatabase,
  params: {
    requestedByUserId: string;
    input: z.infer<typeof createLocationRequestSchema>;
    ipAddress?: string | null;
  }
) {
  return withDbContext(db, { userId: params.requestedByUserId }, async (tx) => {
    const [created] = await tx
      .insert(locationRequests)
      .values({
        requestedNameFa: params.input.requestedNameFa,
        suggestedKind: params.input.suggestedKind,
        parentId: params.input.parentId ?? null,
        latitude: params.input.latitude ?? null,
        longitude: params.input.longitude ?? null,
        addressNote: params.input.addressNote ?? null,
        requestedByUserId: params.requestedByUserId,
        status: "PENDING",
      })
      .returning();

    await writeAuditLog(tx, {
      actorUserId: params.requestedByUserId,
      action: "LOCATION_REQUEST_CREATED",
      entityType: "location_request",
      entityId: created!.id,
      diff: { requestedNameFa: created!.requestedNameFa },
      ipAddress: params.ipAddress ?? null,
    });

    return created!;
  });
}

export async function listLocationRequestsForAdmin(db: AppDatabase) {
  return withDbContext(db, { isCentralAdmin: true }, async (tx) => {
    return tx.select().from(locationRequests).orderBy(desc(locationRequests.createdAt)).limit(200);
  });
}

export async function reviewLocationRequest(
  db: AppDatabase,
  params: {
    id: string;
    actorUserId: string;
    input: z.infer<typeof reviewLocationRequestSchema>;
    ipAddress?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  if (params.input.decision === "REJECT" && !params.input.reviewNote?.trim()) {
    const err = new Error("ثبت دلیل رد درخواست مکان الزامی است.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  return withDbContext(db, { userId: params.actorUserId, isCentralAdmin: true, isSystemJob: true }, async (tx) => {
    const [reqRow] = await tx
      .select()
      .from(locationRequests)
      .where(eq(locationRequests.id, params.id))
      .limit(1);
    if (!reqRow) {
      const err = new Error("درخواست مکان یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    if (reqRow.status !== "PENDING") {
      const err = new Error("این درخواست قبلاً بررسی شده است.") as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    if (params.input.decision === "REJECT") {
      const [updated] = await tx
        .update(locationRequests)
        .set({
          status: "REJECTED",
          reviewedByUserId: params.actorUserId,
          reviewedAt: now,
          reviewNote: params.input.reviewNote ?? null,
        })
        .where(eq(locationRequests.id, reqRow.id))
        .returning();

      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        action: "LOCATION_REQUEST_REJECTED",
        entityType: "location_request",
        entityId: reqRow.id,
        reason: params.input.reviewNote ?? null,
        ipAddress: params.ipAddress ?? null,
      });

      return { request: updated!, location: null };
    }

    // APPROVE: create official location under Aliabad Katoul county by default
    let parentId = reqRow.parentId;
    if (!parentId) {
      const [county] = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(eq(locations.slug, "aliabad-katoul-county"))
        .limit(1);
      parentId = county?.id ?? null;
    }

    const baseSlug = sanitizeSlug(params.input.slug ?? reqRow.requestedNameFa) || `loc-${reqRow.id.slice(0, 8)}`;
    const [dupSlug] = await tx
      .select({ id: locations.id })
      .from(locations)
      .where(eq(locations.slug, baseSlug))
      .limit(1);
    const finalSlug = dupSlug ? `${baseSlug}-${reqRow.id.slice(0, 4)}` : baseSlug;

    const officialName = params.input.officialNameFa?.trim() || reqRow.requestedNameFa;
    const aliases =
      params.input.aliases && params.input.aliases.length > 0
        ? params.input.aliases
        : officialName !== reqRow.requestedNameFa
        ? [reqRow.requestedNameFa]
        : [];

    const [createdLoc] = await tx
      .insert(locations)
      .values({
        parentId,
        slug: finalSlug,
        nameFa: officialName,
        aliasesJson: aliases,
        kind: reqRow.suggestedKind,
        latitude: reqRow.latitude ?? null,
        longitude: reqRow.longitude ?? null,
        isActive: true,
        sortOrder: 80,
      })
      .returning();

    // Link existing requests/record_locations that referenced this pending location request
    await tx
      .update(publicRequests)
      .set({ locationId: createdLoc!.id, updatedAt: now })
      .where(eq(publicRequests.pendingLocationRequestId, reqRow.id));

    await tx
      .update(recordLocations)
      .set({ locationId: createdLoc!.id })
      .where(eq(recordLocations.pendingLocationRequestId, reqRow.id));

    const [updated] = await tx
      .update(locationRequests)
      .set({
        status: "APPROVED",
        approvedLocationId: createdLoc!.id,
        reviewedByUserId: params.actorUserId,
        reviewedAt: now,
        reviewNote: params.input.reviewNote ?? null,
      })
      .where(eq(locationRequests.id, reqRow.id))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      action: "LOCATION_REQUEST_APPROVED",
      entityType: "location_request",
      entityId: reqRow.id,
      diff: { approvedLocationId: createdLoc!.id, slug: finalSlug, nameFa: officialName },
      ipAddress: params.ipAddress ?? null,
    });

    return { request: updated!, location: createdLoc! };
  });
}
