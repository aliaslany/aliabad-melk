import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { agencyMembers, agencyRequestCases, followUps, interactions, visits } from "@/db/schema";

export const createFollowUpSchema = z.object({
  caseId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  assignedMemberId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  dueAt: z.string().datetime(),
});

export const createVisitSchema = z.object({
  caseId: z.string().uuid().optional().nullable(),
  listingId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  memberId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
});

export const createInteractionSchema = z.object({
  caseId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  listingId: z.string().uuid().optional().nullable(),
  type: z.enum([
    "CALL",
    "SMS",
    "MESSAGE",
    "NEGOTIATION",
    "INTERNAL_NOTE",
    "STATUS_CHANGE",
  ]),
  summary: z.string().trim().min(2).max(2000),
  outcome: z.string().trim().max(500).optional().nullable(),
  isVisibleToCustomer: z.boolean().optional().default(false),
  requiresNextAction: z.boolean().optional().default(false),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
});

async function ensureCaseOperational(
  tx: Parameters<Parameters<typeof withDbContext>[2]>[0],
  agencyId: string,
  caseId?: string | null
) {
  if (!caseId) return;
  const [c] = await tx
    .select({ id: agencyRequestCases.id, revoked: agencyRequestCases.operationalAccessRevokedAt })
    .from(agencyRequestCases)
    .where(and(eq(agencyRequestCases.id, caseId), eq(agencyRequestCases.agencyId, agencyId)))
    .limit(1);
  if (!c) {
    const err = new Error("پرونده در محدوده دسترسی شما نیست.") as Error & { status?: number };
    err.status = 403;
    throw err;
  }
  if (c.revoked) {
    const err = new Error("مدت رسیدگی یا دسترسی دفتر به این پرونده پایان یافته است.") as Error & {
      status?: number;
    };
    err.status = 409;
    throw err;
  }
}

export async function createFollowUp(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createFollowUpSchema>;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    await ensureCaseOperational(tx, params.agencyId, params.input.caseId);
    const [created] = await tx
      .insert(followUps)
      .values({
        agencyId: params.agencyId,
        caseId: params.input.caseId ?? null,
        customerId: params.input.customerId ?? null,
        assignedMemberId: params.input.assignedMemberId,
        title: params.input.title,
        dueAt: new Date(params.input.dueAt),
        createdByUserId: params.actorUserId,
      })
      .returning();
    return created!;
  });
}

export async function createVisit(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createVisitSchema>;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    await ensureCaseOperational(tx, params.agencyId, params.input.caseId);
    const [created] = await tx
      .insert(visits)
      .values({
        agencyId: params.agencyId,
        caseId: params.input.caseId ?? null,
        listingId: params.input.listingId ?? null,
        customerId: params.input.customerId ?? null,
        memberId: params.input.memberId,
        scheduledAt: new Date(params.input.scheduledAt),
        createdByUserId: params.actorUserId,
      })
      .returning();
    return created!;
  });
}

export async function createInteraction(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.input<typeof createInteractionSchema>;
  }
) {
  const nextDue = params.input.nextFollowUpAt
    ? new Date(params.input.nextFollowUpAt)
    : null;

  const created = await withDbContext(db, params.ctx, async (tx) => {
    await ensureCaseOperational(tx, params.agencyId, params.input.caseId);
    // Internal notes must NEVER be accidentally marked visible to customer
    const visibleToCustomer =
      params.input.type === "INTERNAL_NOTE" ? false : Boolean(params.input.isVisibleToCustomer);

    const [row] = await tx
      .insert(interactions)
      .values({
        agencyId: params.agencyId,
        caseId: params.input.caseId ?? null,
        customerId: params.input.customerId ?? null,
        listingId: params.input.listingId ?? null,
        type: params.input.type,
        summary: params.input.summary,
        outcome: params.input.outcome ?? null,
        isVisibleToCustomer: visibleToCustomer,
        requiresNextAction: Boolean(params.input.requiresNextAction),
        nextFollowUpAt: nextDue,
        createdByUserId: params.actorUserId,
      })
      .returning();

    if (params.input.caseId && params.input.requiresNextAction && nextDue) {
      const [member] = await tx
        .select({ id: agencyMembers.id })
        .from(agencyMembers)
        .where(
          and(
            eq(agencyMembers.agencyId, params.agencyId),
            eq(agencyMembers.userId, params.actorUserId),
            eq(agencyMembers.isActive, true)
          )
        )
        .limit(1);
      if (member) {
        await tx.insert(followUps).values({
          agencyId: params.agencyId,
          caseId: params.input.caseId,
          customerId: params.input.customerId ?? null,
          assignedMemberId: member.id,
          title: `پیگیری بعدی: ${params.input.summary.slice(0, 80)}`,
          dueAt: nextDue,
          createdByUserId: params.actorUserId,
        });
      }
    }

    return row!;
  });

  // Flowchart 1 decision node: «نیاز به اقدام بعدی؟» — safe narrow system update after RLS check passed
  if (params.input.caseId) {
    await withDbContext(db, { isSystemJob: true }, async (tx) => {
      await tx
        .update(agencyRequestCases)
        .set({
          requiresNextAction: Boolean(params.input.requiresNextAction),
          nextActionDueAt: params.input.requiresNextAction ? nextDue : null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(agencyRequestCases.id, params.input.caseId!),
            eq(agencyRequestCases.agencyId, params.agencyId)
          )
        );
    });
  }

  return created;
}

export async function listScopedActivities(db: AppDatabase, ctx: DbContext) {
  const now = new Date();
  return withDbContext(db, ctx, async (tx) => {
    const [followUpRows, overdueRows, visitRows, interactionRows] = await Promise.all([
      tx.select().from(followUps).orderBy(desc(followUps.dueAt)).limit(50),
      tx
        .select()
        .from(followUps)
        .where(and(isNull(followUps.completedAt), lte(followUps.dueAt, now)))
        .orderBy(followUps.dueAt)
        .limit(30),
      tx.select().from(visits).orderBy(desc(visits.scheduledAt)).limit(50),
      tx.select().from(interactions).orderBy(desc(interactions.createdAt)).limit(50),
    ]);
    return {
      followUps: followUpRows,
      overdueFollowUps: overdueRows,
      visits: visitRows,
      interactions: interactionRows,
    };
  });
}
