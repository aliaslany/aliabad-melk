import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { listSmsTemplates, updateSmsTemplate } from "@/modules/sms/service";

const updateSchema = z.object({
  eventCode: z.string().trim().min(2).max(64),
  melipayamakBodyId: z
    .string()
    .trim()
    .regex(/^\d*$/, "شناسه پترن باید فقط شامل رقم باشد.")
    .max(32)
    .nullable(),
  bodyPreviewFa: z.string().trim().min(2).max(500).optional(),
  isEnabled: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const templates = await listSmsTemplates(db);
    return NextResponse.json({ ok: true, templates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const body = updateSchema.parse(await request.json());
    const updated = await updateSmsTemplate(db, {
      ...body,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, template: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
