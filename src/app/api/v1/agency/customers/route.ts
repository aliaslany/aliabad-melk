import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  createAgencyCustomer,
  createCustomerSchema,
  listAgencyCustomers,
} from "@/modules/customers/service";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const customers = await listAgencyCustomers(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, customers });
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
    const input = createCustomerSchema.parse(await request.json());
    const customer = await createAgencyCustomer(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      input,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, customer }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
