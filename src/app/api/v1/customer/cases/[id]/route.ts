import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { getCustomerCaseDetail } from "@/modules/cases/service";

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
    const detail = await getCustomerCaseDetail(db, {
      customerUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
    });
    if (!detail) {
      return NextResponse.json(
        { ok: false, error: "NOT_FOUND", message: "پرونده یافت نشد." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, ...detail });
  } catch (err) {
    return handleApiError(err);
  }
}
