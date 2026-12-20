import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { updateAgencyCustomer, updateCustomerSchema } from "@/modules/customers/service";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const { id } = await context.params;
    const input = updateCustomerSchema.parse(await request.json());
    const updated = await updateAgencyCustomer(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      customerId: uuidSchema.parse(id),
      input,
      ipAddress: getClientIp(request),
    });
    if (!updated) {
      return NextResponse.json({ ok: false, message: "مشتری یافت نشد." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, customer: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
