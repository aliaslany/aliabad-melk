import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAgencyMember, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { listAgencyCases } from "@/modules/cases/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyMember(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    // For AGENT role, PostgreSQL RLS strictly filters to actively assigned cases ONLY.
    const cases = await listAgencyCases(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, cases });
  } catch (err) {
    return handleApiError(err);
  }
}
