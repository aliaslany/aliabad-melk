import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  submitPublicRequest,
  submitPublicRequestSchema,
} from "@/modules/requests/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const input = submitPublicRequestSchema.parse(await request.json());
    const created = await submitPublicRequest(db, {
      customerUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json(
      {
        ok: true,
        trackingCode: created.request.trackingCode,
        caseId: created.case.id,
        submissionGroupId: created.submissionGroupId,
        agencyNameFa: created.agency.nameFa,
        responseDeadlineAt: created.case.responseDeadlineAt,
        cases: created.cases.map((item) => ({
          caseId: item.case.id,
          trackingCode: item.request.trackingCode,
          kind: item.request.kind,
          customerRoleCode: item.request.customerRoleCode,
        })),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
