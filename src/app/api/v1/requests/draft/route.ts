import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { saveDraftSchema, saveDraftSubmission } from "@/modules/requests/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = saveDraftSchema.parse(await request.json());
    const draft = await saveDraftSubmission(db, {
      customerUserId: auth.userId,
      input,
    });
    return NextResponse.json(
      { ok: true, draftCaseId: draft.case.id, requestId: draft.request.id, trackingCode: draft.request.trackingCode },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
