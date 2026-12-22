import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  reviewLocationRequest,
  reviewLocationRequestSchema,
} from "@/modules/catalog/location-requests";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const input = reviewLocationRequestSchema.parse(await request.json());
    const result = await reviewLocationRequest(db, {
      id: z.string().uuid().parse(id),
      actorUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
