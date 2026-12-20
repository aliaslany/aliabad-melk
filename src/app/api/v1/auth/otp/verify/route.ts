import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { verifyOtpAndLogin } from "@/modules/auth/otp";
import {
  buildSessionCookieOptions,
  resolveHomeRouteForAuth,
} from "@/modules/auth/session";

const verifySchema = z.object({
  phone: z.string().trim().min(10).max(20),
  code: z.string().trim().min(6).max(10),
});

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = verifySchema.parse(await request.json());
    const result = await verifyOtpAndLogin(getDb(), {
      rawPhone: body.phone,
      rawCode: body.code,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, message: result.message },
        { status: result.status }
      );
    }

    const res = NextResponse.json({
      ok: true,
      redirectTo: resolveHomeRouteForAuth(result.auth),
      user: {
        id: result.auth.userId,
        phone: result.auth.phone,
        fullName: result.auth.fullName,
        roleCodes: result.auth.roleCodes,
        isCentralAdmin: result.auth.isCentralAdmin,
        activeAgencyId: result.auth.activeAgencyId,
        memberships: result.auth.memberships,
      },
    });
    const cookieOpts = buildSessionCookieOptions(result.expiresAt);
    res.cookies.set(cookieOpts.name, result.token, {
      httpOnly: cookieOpts.httpOnly,
      sameSite: cookieOpts.sameSite,
      secure: cookieOpts.secure,
      path: cookieOpts.path,
      expires: cookieOpts.expires,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
