import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import {
  updateAgencyPublicProfile,
  updateAgencyPublicProfileSchema,
} from "@/modules/agencies/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = updateAgencyPublicProfileSchema.parse(await request.json());
    const agency = await updateAgencyPublicProfile(db, {
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, agency });
  } catch (err) {
    return handleApiError(err);
  }
}
