import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { listPendingPublicListingsForAdmin } from "@/modules/agencies/service";
import { handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const listings = await listPendingPublicListingsForAdmin(db);
    return NextResponse.json({ ok: true, listings });
  } catch (err) {
    return handleApiError(err);
  }
}
