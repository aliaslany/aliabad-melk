import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { getAgencyCaseDetail } from "@/modules/cases/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const detail = await getAgencyCaseDetail(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
    });
    if (!detail) {
      return NextResponse.json(
        { ok: false, error: "NOT_FOUND", message: "پرونده در این دفتر یافت نشد." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, ...detail });
  } catch (err) {
    return handleApiError(err);
  }
}
