import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import {
  agencyApplicationSchema,
  applyForAgency,
  listPublishedAgencies,
} from "@/modules/agencies/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function GET() {
  try {
    const data = await listPublishedAgencies(getDb());
    return NextResponse.json({ ok: true, agencies: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const auth = requireAuth(await resolveSessionByToken(db, token));
    const input = agencyApplicationSchema.parse(await request.json());
    const created = await applyForAgency(db, {
      applicantUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, agency: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
