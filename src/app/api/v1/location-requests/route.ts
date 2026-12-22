import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  createLocationRequest,
  createLocationRequestSchema,
} from "@/modules/catalog/location-requests";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = createLocationRequestSchema.parse(await request.json());
    const created = await createLocationRequest(db, {
      requestedByUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, locationRequest: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
