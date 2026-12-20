import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { sessions } from "@/db/schema";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { AuthError, requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const bodySchema = z.object({
  agencyId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const auth = requireAuth(await resolveSessionByToken(db, token));
    const body = bodySchema.parse(await request.json());

    const membership = auth.memberships.find((m) => m.agencyId === body.agencyId);
    if (!membership) {
      throw new AuthError(
        403,
        "FORBIDDEN_AGENCY_SWITCH",
        "شما عضو فعال این دفتر نیستید."
      );
    }

    await db
      .update(sessions)
      .set({ activeAgencyId: membership.agencyId })
      .where(eq(sessions.id, auth.sessionId));

    return NextResponse.json({
      ok: true,
      activeAgencyId: membership.agencyId,
      role: membership.role,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
