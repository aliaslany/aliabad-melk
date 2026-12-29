import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { reviewPublicListingApproval } from "@/modules/agencies/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(400).optional().nullable(),
});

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
    const body = bodySchema.parse(await request.json());
    const listing = await reviewPublicListingApproval(db, {
      listingId: uuidSchema.parse(id),
      decision: body.decision,
      reason: body.reason ?? null,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, listing });
  } catch (err) {
    return handleApiError(err);
  }
}
