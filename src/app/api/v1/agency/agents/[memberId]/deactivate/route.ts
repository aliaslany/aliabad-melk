import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { deactivateAgentWithHandover } from "@/modules/assignments/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const bodySchema = z.object({
  handoverToMemberId: z.string().uuid().optional().nullable(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { memberId } = await context.params;
    const body = bodySchema.parse(await request.json());
    const result = await deactivateAgentWithHandover(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      memberId: z.string().uuid().parse(memberId),
      handoverToMemberId: body.handoverToMemberId,
      reason: body.reason,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
