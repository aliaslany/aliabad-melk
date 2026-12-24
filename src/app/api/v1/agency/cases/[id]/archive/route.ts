import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { agencyArchiveCase } from "@/modules/cases/service";

const archiveSchema = z
  .object({ reason: z.string().trim().max(400).optional() })
  .optional();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const body = archiveSchema.parse(await request.json().catch(() => ({})));
    const updated = await agencyArchiveCase(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
      reason: body?.reason,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, case: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
