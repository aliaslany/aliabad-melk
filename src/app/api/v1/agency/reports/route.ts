import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { getAgencyDashboardStats } from "@/modules/reports/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const stats = await getAgencyDashboardStats(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, stats });
  } catch (err) {
    return handleApiError(err);
  }
}
