import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  customerSetDurationSchema,
  customerSetHandlingDuration,
} from "@/modules/cases/service";

export async function POST(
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
    const input = customerSetDurationSchema.parse(await request.json());
    const updated = await customerSetHandlingDuration(db, {
      customerUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
      durationCode: input.durationCode,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, case: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
