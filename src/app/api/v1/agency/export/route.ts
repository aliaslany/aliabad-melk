import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAgencyManager, toDbContext } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { exportAgencyCrmData } from "@/modules/export/service";

const querySchema = z.object({
  dataset: z.enum(["customers", "listings", "cases", "all"]).default("customers"),
  format: z.enum(["csv", "json"]).default("csv"),
});

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { auth, membership } = requireAgencyManager(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const url = new URL(request.url);
    const parsed = querySchema.parse({
      dataset: url.searchParams.get("dataset") ?? "customers",
      format: url.searchParams.get("format") ?? "csv",
    });

    const result = await exportAgencyCrmData(db, {
      ctx: toDbContext(auth, { agencyId: membership.agencyId }),
      agencyId: membership.agencyId,
      actorUserId: auth.userId,
      dataset: parsed.dataset,
      format: parsed.format,
      ipAddress: getClientIp(request),
    });

    return new NextResponse(result.body, {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
