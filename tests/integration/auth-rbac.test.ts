import { desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type AppDatabase } from "@/db";
import { otpCodes, sessions, users } from "@/db/schema";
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
import { MockSmsProvider } from "@/modules/sms/provider";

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
});
