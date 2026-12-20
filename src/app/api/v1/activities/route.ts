import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  createFollowUp,
  createFollowUpSchema,
  createInteraction,
  createInteractionSchema,
  createVisit,
  createVisitSchema,
  listScopedActivities,
} from "@/modules/activities/service";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAgencyMember, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const postSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("follow_up"), data: createFollowUpSchema }),
  z.object({ kind: z.literal("visit"), data: createVisitSchema }),
  z.object({ kind: z.literal("interaction"), data: createInteractionSchema }),
]);

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyMember(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const activities = await listScopedActivities(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, ...activities });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyMember(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const ctx = toDbContext(auth, { agencyId: membership.agencyId });
    const body = postSchema.parse(await request.json());

    let item;
    if (body.kind === "follow_up") {
      item = await createFollowUp(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    } else if (body.kind === "visit") {
      item = await createVisit(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    } else {
      item = await createInteraction(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    }

    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
