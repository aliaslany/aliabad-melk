import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { otpCodes, roles, userRoles, users } from "@/db/schema";
import {
  generateOtpCode,
  hashOtpCode,
  timingSafeEqualStr,
} from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { normalizeIranMobile, toEnglishDigits } from "@/lib/persian";
import { writeAuditLog } from "@/modules/audit/service";
import type { SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";
import { consumeRateLimit } from "./rate-limit";
import { createSession, resolveSessionByToken, type AuthContext } from "./session";

export const OTP_TTL_SECONDS = 120;
export const OTP_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_PHONE_HOURLY_LIMIT = 5;
export const OTP_IP_HOURLY_LIMIT = 20;

const SAFE_MELIPAYAMAK_ERROR_CODES = new Set([
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "11",
  "35",
]);

function getOtpPepper(): string {
  const env = getEnv();
  return env.OTP_PEPPER ?? "dev-only-otp-pepper-replace-in-prod";
}

export async function requestOtpCode(
  db: AppDatabase,
  params: {
    rawPhone: string;
    ipAddress?: string | null;
    provider?: SmsProvider;
    now?: Date;
  }
): Promise<
  | {
      ok: true;
      phone: string;
      expiresInSeconds: number;
      cooldownSeconds: number;
      devOtp?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      message: string;
      retryAfterSeconds?: number;
    }
> {
  const now = params.now ?? new Date();
  const phone = normalizeIranMobile(params.rawPhone);
  if (!phone) {
    return {
      ok: false,
      status: 400,
      error: "INVALID_PHONE",
      message: "شماره موبایل معتبر نیست (مثال: 0911xxxxxxx).",
    };
  }

  // Per-phone 60s cooldown
  const cooldown = await consumeRateLimit(db, {
    key: `otp:cooldown:${phone}`,
    limit: 1,
    windowSeconds: OTP_COOLDOWN_SECONDS,
    now,
  });
  if (!cooldown.allowed) {
    return {
      ok: false,
      status: 429,
      error: "OTP_COOLDOWN",
      message: "لطفاً پیش از درخواست مجدد کد تأیید کمی صبر کنید.",
      retryAfterSeconds: cooldown.retryAfterSeconds,
    };
  }

  // Per-phone hourly limit
  const phoneLimit = await consumeRateLimit(db, {
    key: `otp:phone:${phone}`,
    limit: OTP_PHONE_HOURLY_LIMIT,
    windowSeconds: 3600,
    now,
  });
  if (!phoneLimit.allowed) {
    return {
      ok: false,
      status: 429,
      error: "OTP_PHONE_LIMIT",
      message: "تعداد درخواست کد تأیید برای این شماره بیش از حد مجاز است.",
      retryAfterSeconds: phoneLimit.retryAfterSeconds,
    };
  }

  // Per-IP hourly limit
  if (params.ipAddress) {
    const ipLimit = await consumeRateLimit(db, {
      key: `otp:ip:${params.ipAddress}`,
      limit: OTP_IP_HOURLY_LIMIT,
      windowSeconds: 3600,
      now,
    });
    if (!ipLimit.allowed) {
      return {
        ok: false,
        status: 429,
        error: "OTP_IP_LIMIT",
        message: "تعداد درخواست‌ها از این شبکه بیش از حد مجاز است.",
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      };
    }
  }

  const env = getEnv();
  const code = generateOtpCode(6);
  const codeHash = hashOtpCode(phone, code, getOtpPepper());
  const expiresAt = new Date(now.getTime() + OTP_TTL_SECONDS * 1000);

  // Invalidate any previous unconsumed OTP codes for this phone
  await db
    .update(otpCodes)
    .set({ consumedAt: now })
    .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt)));

  await db.insert(otpCodes).values({
    phone,
    codeHash,
    maxAttempts: OTP_MAX_ATTEMPTS,
    ipAddress: params.ipAddress ?? null,
    expiresAt,
  });

  const smsResult = await sendSystemPatternSms(db, {
    eventCode: "OTP_LOGIN",
    to: phone,
    variables: [code],
    envBodyIdFallback: env.MELIPAYAMAK_OTP_BODY_ID,
    provider: params.provider,
  });

  await writeAuditLog(db, {
    action: "OTP_REQUESTED",
    entityType: "user_phone",
    entityId: phone,
    diff: { smsOk: smsResult.ok, smsStatus: smsResult.status },
    ipAddress: params.ipAddress ?? null,
  });

  const activeProviderName = params.provider?.name ?? env.SMS_PROVIDER;
  if (!smsResult.ok && activeProviderName === "melipayamak") {
    const safeHint =
      smsResult.error &&
      ((smsResult.providerStatusCode &&
        SAFE_MELIPAYAMAK_ERROR_CODES.has(smsResult.providerStatusCode)) ||
        smsResult.status === "MISSING_BODY_ID" ||
        smsResult.status === "TEMPLATE_DISABLED")
        ? smsResult.error
        : null;
    return {
      ok: false,
      status: 502,
      error: "SMS_DELIVERY_FAILED",
      message: safeHint
        ? `ارسال پیامک کد تأیید با خطا مواجه شد: ${safeHint}`
        : "ارسال پیامک کد تأیید با خطا مواجه شد. لطفاً دقایقی دیگر تلاش کنید.",
    };
  }

  return {
    ok: true,
    phone,
    expiresInSeconds: OTP_TTL_SECONDS,
    cooldownSeconds: OTP_COOLDOWN_SECONDS,
    ...(env.ALLOW_DEV_OTP_PEEK && env.NODE_ENV !== "production" ? { devOtp: code } : {}),
  };
}

export async function verifyOtpAndLogin(
  db: AppDatabase,
  params: {
    rawPhone: string;
    rawCode: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    now?: Date;
  }
): Promise<
  | {
      ok: true;
      token: string;
      expiresAt: Date;
      auth: AuthContext;
    }
  | { ok: false; status: number; error: string; message: string }
> {
  const now = params.now ?? new Date();
  const phone = normalizeIranMobile(params.rawPhone);
  const code = toEnglishDigits(params.rawCode).replace(/\D/g, "");

  if (!phone || code.length !== 6) {
    return {
      ok: false,
      status: 400,
      error: "INVALID_INPUT",
      message: "شماره موبایل یا کد ۶ رقمی معتبر نیست.",
    };
  }

  const [otp] = await db
    .select()
    .from(otpCodes)
    .where(
      and(
        eq(otpCodes.phone, phone),
        isNull(otpCodes.consumedAt),
        gt(otpCodes.expiresAt, now)
      )
    )
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);

  if (!otp) {
    return {
      ok: false,
      status: 401,
      error: "OTP_EXPIRED_OR_MISSING",
      message: "کد تأیید منقضی شده یا وجود ندارد.",
    };
  }

  if (otp.attempts >= otp.maxAttempts) {
    await db
      .update(otpCodes)
      .set({ consumedAt: now })
      .where(eq(otpCodes.id, otp.id));
    return {
      ok: false,
      status: 429,
      error: "OTP_MAX_ATTEMPTS",
      message: "تعداد تلاش‌های ناموفق به حد مجاز رسید. کد جدید دریافت کنید.",
    };
  }

  const expectedHash = hashOtpCode(phone, code, getOtpPepper());
  if (!timingSafeEqualStr(expectedHash, otp.codeHash)) {
    await db
      .update(otpCodes)
      .set({ attempts: otp.attempts + 1 })
      .where(eq(otpCodes.id, otp.id));
    await writeAuditLog(db, {
      action: "LOGIN_FAILED_BAD_OTP",
      entityType: "user_phone",
      entityId: phone,
      ipAddress: params.ipAddress ?? null,
    });
    return {
      ok: false,
      status: 401,
      error: "OTP_INVALID",
      message: "کد تأیید واردشده اشتباه است.",
    };
  }

  // Mark OTP consumed atomically (single-use)
  const consumed = await db
    .update(otpCodes)
    .set({ consumedAt: now })
    .where(and(eq(otpCodes.id, otp.id), isNull(otpCodes.consumedAt)))
    .returning({ id: otpCodes.id });

  if (consumed.length === 0) {
    return {
      ok: false,
      status: 401,
      error: "OTP_ALREADY_USED",
      message: "این کد قبلاً استفاده شده است.",
    };
  }

  // Find or create user with default CUSTOMER role
  let [user] = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  if (!user) {
    const [created] = await db
      .insert(users)
      .values({
        phone,
        phoneVerifiedAt: now,
        lastLoginAt: now,
      })
      .returning();
    user = created!;

    const [customerRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "CUSTOMER"))
      .limit(1);
    if (customerRole) {
      await db
        .insert(userRoles)
        .values({ userId: user.id, roleId: customerRole.id })
        .onConflictDoNothing();
    }
  } else {
    if (!user.isActive || user.isBanned) {
      await writeAuditLog(db, {
        actorUserId: user.id,
        action: "LOGIN_BLOCKED_BANNED",
        entityType: "user",
        entityId: user.id,
        ipAddress: params.ipAddress ?? null,
      });
      return {
        ok: false,
        status: 403,
        error: "USER_BANNED",
        message: "حساب کاربری شما غیرفعال یا مسدود شده است.",
      };
    }
    await db
      .update(users)
      .set({ phoneVerifiedAt: user.phoneVerifiedAt ?? now, lastLoginAt: now, updatedAt: now })
      .where(eq(users.id, user.id));
  }

  const { token, expiresAt } = await createSession(db, {
    userId: user.id,
    ipAddress: params.ipAddress ?? null,
    userAgent: params.userAgent ?? null,
    now,
  });

  const auth = await resolveSessionByToken(db, token, now);
  if (!auth) {
    return {
      ok: false,
      status: 500,
      error: "SESSION_ERROR",
      message: "ایجاد نشست کاربری با خطا مواجه شد.",
    };
  }

  await writeAuditLog(db, {
    actorUserId: user.id,
    action: "LOGIN_SUCCESS",
    entityType: "user",
    entityId: user.id,
    ipAddress: params.ipAddress ?? null,
  });

  return { ok: true, token, expiresAt, auth };
}
