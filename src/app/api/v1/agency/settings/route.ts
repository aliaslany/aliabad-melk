import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { agencySettings } from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { normalizeIranMobile } from "@/lib/persian";

const updateSchema = z.object({
  customSmsSender: z.string().trim().max(32).optional().nullable(),
  smsSignature: z.string().trim().max(120).optional().nullable(),
  defaultResponseNotifyPhone: z.string().trim().max(20).optional().nullable(),
  preSlaWarningHours: z.number().int().min(1).max(23).optional(),
  defaultFollowUpHours: z.number().int().min(1).max(168).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const [row] = await db
      .select()
      .from(agencySettings)
      .where(eq(agencySettings.agencyId, membership.agencyId))
      .limit(1);
    return NextResponse.json({ ok: true, settings: row ?? null });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const body = updateSchema.parse(await request.json());

    let notifyPhone: string | null | undefined = undefined;
    if (body.defaultResponseNotifyPhone !== undefined) {
      if (!body.defaultResponseNotifyPhone) {
        notifyPhone = null;
      } else {
        const normalized = normalizeIranMobile(body.defaultResponseNotifyPhone);
        if (!normalized) {
          return NextResponse.json(
            { ok: false, message: "شماره اطلاع‌رسانی معتبر نیست." },
            { status: 400 }
          );
        }
        notifyPhone = normalized;
      }
    }

    const [updated] = await db
      .insert(agencySettings)
      .values({
        agencyId: membership.agencyId,
        customSmsSender: body.customSmsSender ?? null,
        smsSignature: body.smsSignature ?? null,
        defaultResponseNotifyPhone: notifyPhone ?? null,
        preSlaWarningHours: body.preSlaWarningHours ?? 4,
        defaultFollowUpHours: body.defaultFollowUpHours ?? 24,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: agencySettings.agencyId,
        set: {
          ...(body.customSmsSender !== undefined
            ? { customSmsSender: body.customSmsSender || null }
            : {}),
          ...(body.smsSignature !== undefined
            ? { smsSignature: body.smsSignature || null }
            : {}),
          ...(notifyPhone !== undefined ? { defaultResponseNotifyPhone: notifyPhone } : {}),
          ...(body.preSlaWarningHours !== undefined
            ? { preSlaWarningHours: body.preSlaWarningHours }
            : {}),
          ...(body.defaultFollowUpHours !== undefined
            ? { defaultFollowUpHours: body.defaultFollowUpHours }
            : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    await writeAuditLog(db, {
      actorUserId: auth.userId,
      agencyId: membership.agencyId,
      action: "AGENCY_SETTINGS_UPDATED",
      entityType: "agency_settings",
      entityId: membership.agencyId,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
