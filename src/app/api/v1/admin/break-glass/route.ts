import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { breakGlassReadCase, breakGlassReadSchema } from "@/modules/admin/break-glass";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = breakGlassReadSchema.parse(await request.json());
    const data = await breakGlassReadCase(db, {
      actorUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, case: data });
  } catch (err) {
    return handleApiError(err);
  }
}
