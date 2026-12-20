import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  listSystemSettings,
  updateSettingSchema,
  updateSystemSetting,
} from "@/modules/settings/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const settings = await listSystemSettings(db);
    return NextResponse.json({ ok: true, settings });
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
    const input = updateSettingSchema.parse(await request.json());
    const updated = await updateSystemSetting(db, {
      input,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, setting: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
