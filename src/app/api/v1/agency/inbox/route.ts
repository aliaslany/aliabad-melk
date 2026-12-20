import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { listAgencyCases } from "@/modules/cases/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const cases = await listAgencyCases(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, cases });
  } catch (err) {
    return handleApiError(err);
  }
}
