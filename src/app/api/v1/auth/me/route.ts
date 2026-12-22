import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(2, "نام حداقل باید ۲ حرف باشد.").max(80),
  lastName: z.string().trim().min(2, "نام خانوادگی حداقل باید ۲ حرف باشد.").max(80),
});

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const auth = requireAuth(await resolveSessionByToken(getDb(), token));
    return NextResponse.json({
      ok: true,
      user: {
        id: auth.userId,
        phone: auth.phone,
        firstName: auth.firstName,
        lastName: auth.lastName,
        fullName: auth.fullName,
        profileCompleted: auth.profileCompleted,
        roleCodes: auth.roleCodes,
        isCentralAdmin: auth.isCentralAdmin,
        activeAgencyId: auth.activeAgencyId,
        memberships: auth.memberships,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = updateProfileSchema.parse(await request.json());
    const fullName = `${input.firstName} ${input.lastName}`.trim();
    const now = new Date();

    const [updated] = await db
      .update(users)
      .set({
        firstName: input.firstName,
        lastName: input.lastName,
        fullName,
        profileCompletedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, auth.userId))
      .returning({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        fullName: users.fullName,
        profileCompletedAt: users.profileCompletedAt,
      });

    await writeAuditLog(db, {
      actorUserId: auth.userId,
      action: "USER_PROFILE_COMPLETED",
      entityType: "user",
      entityId: auth.userId,
      diff: { firstName: input.firstName, lastName: input.lastName },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      ok: true,
      user: { ...updated!, profileCompleted: true },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
