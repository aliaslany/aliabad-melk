import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { closeDealByAgency } from "@/modules/cases/service";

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
    const updated = await closeDealByAgency(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
    });
    if (!updated) {
      return NextResponse.json(
        { ok: false, message: "پرونده فعال یافت نشد." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, case: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
