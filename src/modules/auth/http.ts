import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { getEnv } from "@/lib/env";
import { AuthError } from "./rbac";

export function getClientIp(request: NextRequest): string | null {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}

/**
 * Same-origin guard for cookie-authenticated mutating API requests (defense against CSRF).
 */
export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // Non-browser clients / same-origin server fetches without Origin header

  const requestOrigin = new URL(request.url).origin;
  const configuredOrigin = new URL(getEnv().SITE_URL).origin;
  const isLocal =
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(configuredOrigin);

  if (origin !== requestOrigin && origin !== configuredOrigin && !isLocal) {
    throw new AuthError(403, "CSRF_ORIGIN_MISMATCH", "درخواست از مبدأ غیرمجاز مسدود شد.");
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { ok: false, error: err.code, message: err.message },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: "VALIDATION_ERROR",
        message: "اطلاعات ارسال‌شده معتبر نیست.",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }
  if (err instanceof Error && "status" in err) {
    const status = Number((err as { status?: number }).status) || 400;
    return NextResponse.json(
      { ok: false, error: "REQUEST_ERROR", message: err.message },
      { status }
    );
  }
  console.error("Unhandled API error:", err);
  return NextResponse.json(
    { ok: false, error: "INTERNAL_ERROR", message: "خطای داخلی سرور رخ داد." },
    { status: 500 }
  );
}
