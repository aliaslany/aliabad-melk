import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  createCaseEditVersion,
  createVersionEditSchema,
  listCaseVersions,
} from "@/modules/cases/versions";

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
    const versions = await listCaseVersions(db, { userId: auth.userId }, z.string().uuid().parse(id));
    return NextResponse.json({ ok: true, versions });
  } catch (err) {
    return handleApiError(err);
  }
}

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
    const input = createVersionEditSchema.parse(await request.json());
    const version = await createCaseEditVersion(db, {
      customerUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, version }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
