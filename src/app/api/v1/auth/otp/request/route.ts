import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requestOtpCode } from "@/modules/auth/otp";

const requestSchema = z.object({
  phone: z.string().trim().min(10).max(20),
});

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = requestSchema.parse(await request.json());
    const result = await requestOtpCode(getDb(), {
      rawPhone: body.phone,
      ipAddress: getClientIp(request),
    });
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          message: result.message,
          retryAfterSeconds: result.retryAfterSeconds,
        },
        {
          status: result.status,
          headers: result.retryAfterSeconds
            ? { "Retry-After": String(result.retryAfterSeconds) }
            : undefined,
        }
      );
    }
    return NextResponse.json({
      ok: true,
      phone: result.phone,
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds,
      ...(result.devOtp ? { devOtp: result.devOtp } : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
