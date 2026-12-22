import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  customerAddOrReplaceDocuments,
  customerAttachDocsSchema,
} from "@/modules/cases/service";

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
    const input = customerAttachDocsSchema.parse(await request.json());
    const result = await customerAddOrReplaceDocuments(db, {
      customerUserId: auth.userId,
      caseId: z.string().uuid().parse(id),
      input,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
