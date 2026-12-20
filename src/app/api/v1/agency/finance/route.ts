import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  createCommissionSchema,
  createExpenseSchema,
  createTransactionSchema,
  listAgencyFinance,
  recordCommission,
  recordExpense,
  recordTransaction,
} from "@/modules/finance/service";

const postSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("transaction"), data: createTransactionSchema }),
  z.object({ kind: z.literal("commission"), data: createCommissionSchema }),
  z.object({ kind: z.literal("expense"), data: createExpenseSchema }),
]);

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const data = await listAgencyFinance(
      db,
      toDbContext(auth, { agencyId: membership.agencyId })
    );
    return NextResponse.json({ ok: true, ...data });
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
    const ctx = toDbContext(auth, { agencyId: membership.agencyId });
    const body = postSchema.parse(await request.json());

    let item;
    if (body.kind === "transaction") {
      item = await recordTransaction(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    } else if (body.kind === "commission") {
      item = await recordCommission(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    } else {
      item = await recordExpense(db, {
        ctx,
        agencyId: membership.agencyId,
        actorUserId: auth.userId,
        input: body.data,
      });
    }
    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
