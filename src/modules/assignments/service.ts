import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import {
  agencyMembers,
  agencyRequestCases,
  assignmentHistory,
  assignments,
  roles,
  userRoles,
  users,
} from "@/db/schema";
import { normalizeIranMobile } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";
import { revokeAllUserSessions } from "@/modules/auth/session";

export const createAgentSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  fullName: z.string().trim().min(2).max(120),
  titleFa: z.string().trim().max(80).optional().default("مشاور فروش"),
});

export const assignCaseSchema = z.object({
  caseId: z.string().uuid(),
  toMemberId: z.string().uuid(),
  followUpDueAt: z.string().datetime().optional().nullable(),
  reason: z.string().trim().max(300).optional(),
});

export async function listAgencyMembers(db: AppDatabase, agencyId: string) {
  return db
    .select({
      memberId: agencyMembers.id,
      userId: users.id,
      phone: users.phone,
      fullName: users.fullName,
      role: agencyMembers.role,
      titleFa: agencyMembers.titleFa,
      isActive: agencyMembers.isActive,
      deactivatedAt: agencyMembers.deactivatedAt,
      createdAt: agencyMembers.createdAt,
    })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(eq(agencyMembers.agencyId, agencyId))
    .orderBy(desc(agencyMembers.isActive), agencyMembers.role, users.fullName);
}

export async function createOrInviteAgent(
  db: AppDatabase,
  params: {
    agencyId: string;
    actorUserId: string;
    input: z.input<typeof createAgentSchema>;
    ipAddress?: string | null;
  }
) {
  const phone = normalizeIranMobile(params.input.phone);
  if (!phone) {
    const err = new Error("شماره موبایل مشاور معتبر نیست.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  return db.transaction(async (tx) => {
    let [user] = await tx.select().from(users).where(eq(users.phone, phone)).limit(1);
    if (!user) {
      const [createdUser] = await tx
        .insert(users)
        .values({ phone, fullName: params.input.fullName })
        .returning();
      user = createdUser!;
    }

    const [existingMember] = await tx
      .select()
      .from(agencyMembers)
      .where(
        and(eq(agencyMembers.agencyId, params.agencyId), eq(agencyMembers.userId, user.id))
      )
      .limit(1);

    let member;
    if (existingMember) {
      if (existingMember.isActive) {
        const err = new Error("این کاربر هم‌اکنون عضو فعال این دفتر است.") as Error & {
          status?: number;
        };
        err.status = 409;
        throw err;
      }
      const [reactivated] = await tx
        .update(agencyMembers)
        .set({
          isActive: true,
          deactivatedAt: null,
          deactivatedByUserId: null,
          titleFa: params.input.titleFa,
          updatedAt: new Date(),
        })
        .where(eq(agencyMembers.id, existingMember.id))
        .returning();
      member = reactivated!;
    } else {
      const [inserted] = await tx
        .insert(agencyMembers)
        .values({
          agencyId: params.agencyId,
          userId: user.id,
          role: "AGENT",
          titleFa: params.input.titleFa,
          isActive: true,
        })
        .returning();
      member = inserted!;
    }

    const [agentRole] = await tx.select().from(roles).where(eq(roles.code, "AGENT")).limit(1);
    if (agentRole) {
      await tx
        .insert(userRoles)
        .values({
          userId: user.id,
          roleId: agentRole.id,
          grantedByUserId: params.actorUserId,
        })
        .onConflictDoNothing();
    }

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "AGENT_ADDED",
      entityType: "agency_member",
      entityId: member.id,
      diff: { userId: user.id, role: member.role },
      ipAddress: params.ipAddress ?? null,
    });

    return { ...member, phone: user.phone, fullName: user.fullName };
  });
}

/**
 * Manager-only case assignment / reassignment with append-only `assignment_history`.
 */
export async function assignOrReassignCase(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof assignCaseSchema>;
    actionType?: "ASSIGN" | "REASSIGN" | "DEACTIVATION_HANDOVER";
    ipAddress?: string | null;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [targetMember] = await tx
      .select()
      .from(agencyMembers)
      .where(
        and(
          eq(agencyMembers.id, params.input.toMemberId),
          eq(agencyMembers.agencyId, params.agencyId),
          eq(agencyMembers.isActive, true)
        )
      )
      .limit(1);
    if (!targetMember) {
      const err = new Error("مشاور مقصد در این دفتر فعال نیست.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }

    const [targetCase] = await tx
      .select()
      .from(agencyRequestCases)
      .where(
        and(
          eq(agencyRequestCases.id, params.input.caseId),
          eq(agencyRequestCases.agencyId, params.agencyId)
        )
      )
      .limit(1);
    if (!targetCase) {
      const err = new Error("پرونده در این دفتر یافت نشد.") as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    if (targetCase.operationalAccessRevokedAt) {
      const err = new Error("دسترسی عملیاتی دفتر به این پرونده لغو شده است.") as Error & {
        status?: number;
      };
      err.status = 409;
      throw err;
    }

    const [prevAssignment] = await tx
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.agencyId, params.agencyId),
          eq(assignments.caseId, params.input.caseId),
          eq(assignments.isActive, true)
        )
      )
      .limit(1);

    const now = new Date();
    if (prevAssignment) {
      await tx
        .update(assignments)
        .set({ isActive: false, endedAt: now })
        .where(eq(assignments.id, prevAssignment.id));
    }

    const [created] = await tx
      .insert(assignments)
      .values({
        agencyId: params.agencyId,
        caseId: params.input.caseId,
        assignedToMemberId: targetMember.id,
        assignedToUserId: targetMember.userId,
        assignedByUserId: params.actorUserId,
        followUpDueAt: params.input.followUpDueAt ? new Date(params.input.followUpDueAt) : null,
        isActive: true,
        assignedAt: now,
      })
      .returning();

    const actionType =
      params.actionType ?? (prevAssignment ? "REASSIGN" : "ASSIGN");

    await tx.insert(assignmentHistory).values({
      agencyId: params.agencyId,
      caseId: params.input.caseId,
      fromMemberId: prevAssignment?.assignedToMemberId ?? null,
      toMemberId: targetMember.id,
      actionByUserId: params.actorUserId,
      actionType,
      reason: params.input.reason ?? null,
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: `CASE_${actionType}`,
      entityType: "agency_request_case",
      entityId: params.input.caseId,
      reason: params.input.reason ?? null,
      diff: {
        fromMemberId: prevAssignment?.assignedToMemberId ?? null,
        toMemberId: targetMember.id,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return created!;
  });
}

/**
 * Deactivates an agent WITHOUT deleting any historical data (Article 26):
 * - Revokes all active sessions for that user
 * - Hands over active assignments to `handoverToMemberId` (or unassigns cleanly)
 * - Appends DEACTIVATION_HANDOVER entries to `assignment_history`
 */
export async function deactivateAgentWithHandover(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    memberId: string;
    handoverToMemberId?: string | null;
    reason?: string;
    ipAddress?: string | null;
  }
) {
  const [member] = await db
    .select()
    .from(agencyMembers)
    .where(
      and(
        eq(agencyMembers.id, params.memberId),
        eq(agencyMembers.agencyId, params.agencyId),
        eq(agencyMembers.role, "AGENT")
      )
    )
    .limit(1);
  if (!member) {
    const err = new Error("مشاور یافت نشد.") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  const now = new Date();
  let handedOverCount = 0;

  await withDbContext(db, params.ctx, async (tx) => {
    const activeCases = await tx
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.agencyId, params.agencyId),
          eq(assignments.assignedToMemberId, member.id),
          eq(assignments.isActive, true)
        )
      );

    await tx
      .update(agencyMembers)
      .set({
        isActive: false,
        deactivatedAt: now,
        deactivatedByUserId: params.actorUserId,
        updatedAt: now,
      })
      .where(eq(agencyMembers.id, member.id));

    for (const a of activeCases) {
      await tx
        .update(assignments)
        .set({ isActive: false, endedAt: now })
        .where(eq(assignments.id, a.id));

      if (params.handoverToMemberId) {
        const [dest] = await tx
          .select()
          .from(agencyMembers)
          .where(
            and(
              eq(agencyMembers.id, params.handoverToMemberId),
              eq(agencyMembers.agencyId, params.agencyId),
              eq(agencyMembers.isActive, true)
            )
          )
          .limit(1);
        if (dest) {
          await tx.insert(assignments).values({
            agencyId: params.agencyId,
            caseId: a.caseId,
            assignedToMemberId: dest.id,
            assignedToUserId: dest.userId,
            assignedByUserId: params.actorUserId,
            followUpDueAt: a.followUpDueAt,
            isActive: true,
            assignedAt: now,
          });
          await tx.insert(assignmentHistory).values({
            agencyId: params.agencyId,
            caseId: a.caseId,
            fromMemberId: member.id,
            toMemberId: dest.id,
            actionByUserId: params.actorUserId,
            actionType: "DEACTIVATION_HANDOVER",
            reason: params.reason ?? "غیرفعال‌سازی مشاور",
          });
          handedOverCount += 1;
        }
      } else {
        await tx.insert(assignmentHistory).values({
          agencyId: params.agencyId,
          caseId: a.caseId,
          fromMemberId: member.id,
          toMemberId: null,
          actionByUserId: params.actorUserId,
          actionType: "UNASSIGN",
          reason: params.reason ?? "غیرفعال‌سازی مشاور",
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "AGENT_DEACTIVATED",
      entityType: "agency_member",
      entityId: member.id,
      reason: params.reason ?? null,
      diff: { handedOverCount, handoverToMemberId: params.handoverToMemberId ?? null },
      ipAddress: params.ipAddress ?? null,
    });
  });

  // Immediately revoke active sessions so deactivated agent loses access
  await revokeAllUserSessions(db, member.userId, now);

  return { ok: true, handedOverCount };
}
