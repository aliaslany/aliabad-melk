import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import {
  createAgentSchema,
  createOrInviteAgent,
  listAgencyMembers,
} from "@/modules/assignments/service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const members = await listAgencyMembers(db, membership.agencyId);
    return NextResponse.json({ ok: true, members });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = createAgentSchema.parse(await request.json());
    const agent = await createOrInviteAgent(db, {
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, agent }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
