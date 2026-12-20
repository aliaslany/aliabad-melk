import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { writeAuditLog } from "@/modules/audit/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookieOptions,
  resolveSessionByToken,
  revokeSessionByToken,
} from "@/modules/auth/session";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const auth = await resolveSessionByToken(db, rawToken);
    if (rawToken) {
      await revokeSessionByToken(db, rawToken);
    }
    if (auth) {
      await writeAuditLog(db, {
        actorUserId: auth.userId,
        action: "LOGOUT",
        entityType: "session",
        entityId: auth.sessionId,
        ipAddress: getClientIp(request),
      });
    }
    const res = NextResponse.json({ ok: true });
    const clear = buildClearSessionCookieOptions();
    res.cookies.set(clear.name, "", {
      httpOnly: clear.httpOnly,
      sameSite: clear.sameSite,
      secure: clear.secure,
      path: clear.path,
      maxAge: clear.maxAge,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
