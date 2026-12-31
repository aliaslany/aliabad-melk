import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { listUserNotifications } from "@/modules/notifications/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const limitRaw = Number(new URL(request.url).searchParams.get("limit") ?? "30");
    const limit = Number.isFinite(limitRaw) ? limitRaw : 30;
    const data = await listUserNotifications(db, auth.userId, limit);
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    return handleApiError(err);
  }
}
