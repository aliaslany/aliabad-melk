import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { changeAgencySlug } from "@/modules/agencies/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  slug: z.string().trim().min(3).max(64),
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
    const { slug } = bodySchema.parse(await request.json());
    const agency = await changeAgencySlug(db, {
      agencyId: uuidSchema.parse(id),
      newSlug: slug,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, agency });
  } catch (err) {
    return handleApiError(err);
  }
}
