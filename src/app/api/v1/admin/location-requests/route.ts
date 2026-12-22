import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { listLocationRequestsForAdmin } from "@/modules/catalog/location-requests";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const requests = await listLocationRequestsForAdmin(db);
    return NextResponse.json({ ok: true, requests });
  } catch (err) {
    return handleApiError(err);
  }
}
