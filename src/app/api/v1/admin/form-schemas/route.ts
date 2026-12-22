import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  listFormSchemaMatrix,
  upsertFormRuleSchema,
  upsertFormSchemaRule,
} from "@/modules/catalog/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const matrix = await listFormSchemaMatrix(db);
    return NextResponse.json({ ok: true, ...matrix });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = upsertFormRuleSchema.parse(await request.json());
    const rule = await upsertFormSchemaRule(db, {
      input,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, rule });
  } catch (err) {
    return handleApiError(err);
  }
}
