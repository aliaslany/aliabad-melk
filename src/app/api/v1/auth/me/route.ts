import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const auth = requireAuth(await resolveSessionByToken(getDb(), token));
    return NextResponse.json({
      ok: true,
      user: {
        id: auth.userId,
        phone: auth.phone,
        fullName: auth.fullName,
        roleCodes: auth.roleCodes,
        isCentralAdmin: auth.isCentralAdmin,
        activeAgencyId: auth.activeAgencyId,
        memberships: auth.memberships,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
