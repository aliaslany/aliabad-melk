import { desc } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { accessLogs, auditLogs } from "@/db/schema";
import { handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const [audits, accesses] = await Promise.all([
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
      db.select().from(accessLogs).orderBy(desc(accessLogs.createdAt)).limit(100),
    ]);
    return NextResponse.json({ ok: true, auditLogs: audits, accessLogs: accesses });
  } catch (err) {
    return handleApiError(err);
  }
}
