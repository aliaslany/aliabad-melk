import { desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, withDbContext, type AppDatabase } from "@/db";
import { otpCodes, sessions, smsMessages, users } from "@/db/schema";
import * as envModule from "@/lib/env";
import { assertSameOrigin } from "@/modules/auth/http";
import { requestOtpCode, verifyOtpAndLogin } from "@/modules/auth/otp";
import {
  requireAgencyManager,
  requireCentralAdmin,
} from "@/modules/auth/rbac";
import {
  resolveSessionByToken,
  revokeSessionByToken,
} from "@/modules/auth/session";
import { toPersianDigits } from "@/lib/persian";
import { getMockSmsLog, resetMockSmsLog } from "@/modules/sms/factory";
import { MockSmsProvider, type SmsProvider } from "@/modules/sms/provider";
import { sendSystemPatternSms } from "@/modules/sms/service";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phase 1 — Mobile OTP Auth, Sessions, Rate Limiting & RBAC", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  let phoneSeq = 0;

  function uniquePhone(): string {
    phoneSeq += 1;
    const tail = `${Date.now().toString().slice(-6)}${String(phoneSeq).padStart(2, "0")}`;
    return `093${tail}`;
  }

  beforeAll(() => {
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));
    resetMockSmsLog();
  });

  afterAll(async () => {
    await appClient.end({ timeout: 5 });
  });

  it("hashes OTP codes, enforces 60s cooldown, verifies Persian digits, and blocks replay", async () => {
    const phone = uniquePhone();
    const mock = new MockSmsProvider();
    const t0 = new Date("2026-12-20T12:00:00Z");

    const req1 = await requestOtpCode(appDb, {
      rawPhone: phone,
      ipAddress: "10.0.0.10",
      provider: mock,
      now: t0,
    });
    expect(req1.ok).toBe(true);
    expect(mock.sentLog).toHaveLength(1);
    const sentCode = String((mock.sentLog[0]!.variables as string[])[0]);

    // Plaintext OTP code must NEVER be stored in PostgreSQL
    const [otpRow] = await appDb
      .select()
      .from(otpCodes)
      .where(eq(otpCodes.phone, phone))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);
    expect(otpRow?.codeHash).not.toBe(sentCode);
    expect(otpRow?.codeHash).toHaveLength(64);

    // Cooldown rejects immediate repeat request
    const req2 = await requestOtpCode(appDb, {
      rawPhone: phone,
      ipAddress: "10.0.0.10",
      provider: mock,
      now: new Date(t0.getTime() + 10_000),
    });
    expect(req2.ok).toBe(false);
    if (!req2.ok) {
      expect(req2.status).toBe(429);
      expect(req2.error).toBe("OTP_COOLDOWN");
    }

    // Wrong OTP increments attempts
    const bad = await verifyOtpAndLogin(appDb, {
      rawPhone: phone,
      rawCode: "000000" === sentCode ? "111111" : "000000",
      now: new Date(t0.getTime() + 15_000),
    });
    expect(bad.ok).toBe(false);

    // Correct OTP entered in Persian digits succeeds and creates hashed DB session
    const ok = await verifyOtpAndLogin(appDb, {
      rawPhone: phone,
      rawCode: toPersianDigits(sentCode),
      ipAddress: "10.0.0.10",
      userAgent: "vitest",
      now: new Date(t0.getTime() + 20_000),
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;

    const [sessRow] = await appDb
      .select()
      .from(sessions)
      .where(eq(sessions.id, ok.auth.sessionId))
      .limit(1);
    expect(sessRow?.tokenHash).not.toBe(ok.token);
    expect(ok.auth.roleCodes).toContain("CUSTOMER");

    // Replaying the same OTP fails
    const replay = await verifyOtpAndLogin(appDb, {
      rawPhone: phone,
      rawCode: sentCode,
      now: new Date(t0.getTime() + 25_000),
    });
    expect(replay.ok).toBe(false);

    // Session resolves before logout and fails immediately after logout
    const resolved = await resolveSessionByToken(
      appDb,
      ok.token,
      new Date(t0.getTime() + 30_000)
    );
    expect(resolved?.userId).toBe(ok.auth.userId);
    await revokeSessionByToken(appDb, ok.token, new Date(t0.getTime() + 35_000));
    const afterLogout = await resolveSessionByToken(
      appDb,
      ok.token,
      new Date(t0.getTime() + 40_000)
    );
    expect(afterLogout).toBeNull();

    // Ensure RBAC guards fail closed for CUSTOMER
    expect(() => requireCentralAdmin(resolved)).toThrow(/مدیریت مرکزی/);
    expect(() => requireAgencyManager(resolved)).toThrow(/عضو مجاز/);
    expect(() => requireCentralAdmin(null)).toThrow(/وارد حساب کاربری/);
    void getMockSmsLog;
  });

  it("blocks banned users from verifying OTP", async () => {
    const phone = uniquePhone();
    const mock = new MockSmsProvider();
    const now = new Date("2026-12-20T13:00:00Z");

    await requestOtpCode(appDb, { rawPhone: phone, provider: mock, now });
    const sentCode = String((mock.sentLog[0]!.variables as string[])[0]);

    await appDb.insert(users).values({ phone, isBanned: true });
    const res = await verifyOtpAndLogin(appDb, {
      rawPhone: phone,
      rawCode: sentCode,
      now: new Date(now.getTime() + 5000),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.error).toBe("USER_BANNED");
    }
  });

  it("locks OTP after 5 failed attempts", async () => {
    const phone = uniquePhone();
    const mock = new MockSmsProvider();
    const now = new Date("2026-12-20T14:00:00Z");

    await requestOtpCode(appDb, { rawPhone: phone, provider: mock, now });
    const sentCode = String((mock.sentLog[0]!.variables as string[])[0]);
    const wrongCode = sentCode === "123456" ? "654321" : "123456";

    for (let i = 0; i < 5; i += 1) {
      const attempt = await verifyOtpAndLogin(appDb, {
        rawPhone: phone,
        rawCode: wrongCode,
        now: new Date(now.getTime() + (i + 1) * 1000),
      });
      expect(attempt.ok).toBe(false);
    }

    const lockedAttempt = await verifyOtpAndLogin(appDb, {
      rawPhone: phone,
      rawCode: sentCode,
      now: new Date(now.getTime() + 10_000),
    });
    expect(lockedAttempt.ok).toBe(false);
  });

  it("rejects cross-origin mutating requests via CSRF Origin check", () => {
    const evilReq = new NextRequest("https://melk.startstar.ir/api/v1/admin/settings", {
      method: "PATCH",
      headers: { origin: "https://evil.example" },
    });
    expect(() => assertSameOrigin(evilReq)).toThrow(/غیرمجاز/);

    const okReq = new NextRequest("https://melk.startstar.ir/api/v1/admin/settings", {
      method: "PATCH",
      headers: { origin: "https://melk.startstar.ir" },
    });
    expect(() => assertSameOrigin(okReq)).not.toThrow();
  });

  it("handles Melipayamak missing bodyId fallback, redacts OTP bodyText, and prioritizes bodyId", async () => {
    const createStubMelipayamak = (): SmsProvider & {
      sendPattern: ReturnType<typeof vi.fn>;
      sendText: ReturnType<typeof vi.fn>;
    } => ({
      name: "melipayamak",
      sendPattern: vi.fn().mockResolvedValue({
        ok: true,
        providerRecId: "90000001",
        providerStatusCode: "90000001",
      }),
      sendText: vi.fn().mockResolvedValue({
        ok: true,
        providerRecId: "90000002",
        providerStatusCode: "90000002",
      }),
      getDelivery: vi.fn(),
      getCredit: vi.fn(),
    });

    // 1. Without fallback flag -> MISSING_BODY_ID
    const stub1 = createStubMelipayamak();
    const missing = await sendSystemPatternSms(appDb, {
      eventCode: "OTP_LOGIN",
      to: uniquePhone(),
      variables: ["123456"],
      provider: stub1,
      allowTextFallback: false,
      fromNumber: "50004001922354",
    });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe("MISSING_BODY_ID");
    expect(stub1.sendPattern).not.toHaveBeenCalled();
    expect(stub1.sendText).not.toHaveBeenCalled();

    // 2. With opt-in fallback flag & sender line -> calls sendText, redacts OTP in sms_messages
    const phoneFallback = uniquePhone();
    const stub2 = createStubMelipayamak();
    const fallbackRes = await sendSystemPatternSms(appDb, {
      eventCode: "OTP_LOGIN",
      to: phoneFallback,
      variables: ["654321"],
      provider: stub2,
      allowTextFallback: true,
      fromNumber: "50004001922354",
    });
    expect(fallbackRes.ok).toBe(true);
    expect(fallbackRes.status).toBe("SENT");
    expect(fallbackRes.providerRecId).toBe("90000002");
    expect(stub2.sendPattern).not.toHaveBeenCalled();
    expect(stub2.sendText).toHaveBeenCalledWith({
      to: phoneFallback,
      text: expect.stringContaining("654321"),
      from: "50004001922354",
    });

    const [ledgerRow] = await withDbContext(appDb, { isSystemJob: true }, async (tx) =>
      tx
        .select()
        .from(smsMessages)
        .where(eq(smsMessages.recipientPhone, phoneFallback))
        .orderBy(desc(smsMessages.createdAt))
        .limit(1)
    );
    expect(ledgerRow?.bodyText).toBe("[OTP CODE REDACTED]");
    expect(ledgerRow?.senderNumber).toBe("50004001922354");
    expect(ledgerRow?.status).toBe("SENT");

    // 3. Once bodyId IS configured -> sendPattern takes priority even with fallback enabled
    const stub3 = createStubMelipayamak();
    const patternRes = await sendSystemPatternSms(appDb, {
      eventCode: "OTP_LOGIN",
      to: uniquePhone(),
      variables: ["112233"],
      envBodyIdFallback: "48222",
      provider: stub3,
      allowTextFallback: true,
      fromNumber: "50004001922354",
    });
    expect(patternRes.ok).toBe(true);
    expect(patternRes.providerRecId).toBe("90000001");
    expect(stub3.sendPattern).toHaveBeenCalledTimes(1);
    expect(stub3.sendText).not.toHaveBeenCalled();

    // 4. Full requestOtpCode flow via env fallback succeeds & surfaces carrier blacklist (code 35)
    const baseEnv = envModule.getEnv();
    const envSpy = vi.spyOn(envModule, "getEnv").mockReturnValue({
      ...baseEnv,
      SMS_PROVIDER: "melipayamak",
      SMS_ALLOW_TEXT_FALLBACK: true,
      MELIPAYAMAK_FROM_NUMBER: "50004001922354",
      MELIPAYAMAK_OTP_BODY_ID: undefined,
    });
    try {
      const okProvider = createStubMelipayamak();
      const otpOk = await requestOtpCode(appDb, {
        rawPhone: uniquePhone(),
        ipAddress: "10.0.0.91",
        provider: okProvider,
        now: new Date("2026-12-20T15:00:00Z"),
      });
      expect(otpOk.ok).toBe(true);
      expect(okProvider.sendText).toHaveBeenCalledTimes(1);

      const blacklistProvider: SmsProvider = {
        ...createStubMelipayamak(),
        sendText: vi.fn().mockResolvedValue({
          ok: false,
          providerStatusCode: "35",
          errorMessage: "شماره گیرنده در لیست سیاه تبلیغاتی مخابرات قرار دارد",
        }),
      };
      const otpBlocked = await requestOtpCode(appDb, {
        rawPhone: uniquePhone(),
        ipAddress: "10.0.0.92",
        provider: blacklistProvider,
        now: new Date("2026-12-20T15:05:00Z"),
      });
      expect(otpBlocked.ok).toBe(false);
      if (!otpBlocked.ok) {
        expect(otpBlocked.status).toBe(502);
        expect(otpBlocked.error).toBe("SMS_DELIVERY_FAILED");
        expect(otpBlocked.message).toContain("لیست سیاه");
      }
    } finally {
      envSpy.mockRestore();
    }
  });
});
