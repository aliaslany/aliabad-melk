import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { getClientIp, handleApiError } from "@/modules/auth/http";
import { requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { authorizeAndReadDocument } from "@/modules/storage/service";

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
    const url = new URL(request.url);
    const exp = Number(url.searchParams.get("exp") ?? "0");
    const sig = url.searchParams.get("sig") ?? "";

    const result = await authorizeAndReadDocument(db, {
      fileId: id,
      auth,
      exp,
      sig,
      ipAddress: getClientIp(request),
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, message: result.message },
        { status: result.status }
      );
    }

    const encodedName = encodeURIComponent(result.originalName);
    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `${result.isAttachment ? "attachment" : "inline"}; filename*=UTF-8''${encodedName}`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
