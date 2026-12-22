import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { reviewCaseEditVersion, reviewVersionSchema } from "@/modules/cases/versions";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; versionId: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id, versionId } = await context.params;
    const input = reviewVersionSchema.parse(await request.json());
    const version = await reviewCaseEditVersion(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
      versionId: z.string().uuid().parse(versionId),
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, version });
  } catch (err) {
    return handleApiError(err);
  }
}
