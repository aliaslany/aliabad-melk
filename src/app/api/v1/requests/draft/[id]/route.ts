import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  getDraftSubmission,
  saveDraftSchema,
  saveDraftSubmission,
} from "@/modules/requests/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const draft = await getDraftSubmission(db, {
      customerUserId: auth.userId,
      draftCaseId: z.string().uuid().parse(id),
    });
    if (!draft) {
      return NextResponse.json(
        { ok: false, error: "NOT_FOUND", message: "پیش‌نویس یافت نشد." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, draft });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const input = saveDraftSchema.parse(await request.json());
    const draft = await saveDraftSubmission(db, {
      customerUserId: auth.userId,
      draftCaseId: z.string().uuid().parse(id),
      input,
    });
    return NextResponse.json({
      ok: true,
      draftCaseId: draft.case.id,
      requestId: draft.request.id,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
