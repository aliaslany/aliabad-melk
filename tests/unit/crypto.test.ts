import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSensitiveField,
  encryptSensitiveField,
  generateOtpCode,
  generateSessionToken,
  hashOtpCode,
  signPrivateFileToken,
  timingSafeEqualStr,
  verifyPrivateFileToken,
} from "@/lib/crypto";

describe("Security & cryptography helpers", () => {
  const aesKey = crypto.randomBytes(32).toString("hex");
  const pepper = "test-otp-pepper-secret-value";
  const fileSecret = "test-file-signing-secret-value";

  it("generates 6-digit OTP and verifies HMAC hash without storing plaintext", () => {
    const code = generateOtpCode(6);
    expect(code).toMatch(/^\d{6}$/);
    const hash = hashOtpCode("09110000000", code, pepper);
    expect(hash).not.toContain(code);
    expect(timingSafeEqualStr(hash, hashOtpCode("09110000000", code, pepper))).toBe(true);
    expect(timingSafeEqualStr(hash, hashOtpCode("09110000001", code, pepper))).toBe(false);
  });

  it("generates opaque session tokens and SHA-256 hashes", () => {
    const { token, tokenHash } = generateSessionToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(tokenHash).toHaveLength(64);
    expect(tokenHash).not.toBe(token);
  });

  it("encrypts and decrypts sensitive PII with AES-256-GCM and rejects tampering", () => {
    const cipher = encryptSensitiveField("2120001234", aesKey);
    expect(cipher.startsWith("v1:")).toBe(true);
    expect(cipher).not.toContain("2120001234");
    expect(decryptSensitiveField(cipher, aesKey)).toBe("2120001234");

    const tampered = cipher.slice(0, -2) + (cipher.endsWith("aa") ? "bb" : "aa");
    expect(() => decryptSensitiveField(tampered, aesKey)).toThrow();
  });

  it("validates short-lived signed private file tokens and rejects wrong user or expired token", () => {
    const now = 1_700_000_000;
    const { exp, sig } = signPrivateFileToken({
      fileId: "doc-1",
      userId: "user-1",
      secret: fileSecret,
      ttlSeconds: 300,
      nowEpochSec: now,
    });
    expect(
      verifyPrivateFileToken({
        fileId: "doc-1",
        userId: "user-1",
        exp,
        sig,
        secret: fileSecret,
        nowEpochSec: now + 100,
      })
    ).toBe(true);
    expect(
      verifyPrivateFileToken({
        fileId: "doc-1",
        userId: "user-2",
        exp,
        sig,
        secret: fileSecret,
        nowEpochSec: now + 100,
      })
    ).toBe(false);
    expect(
      verifyPrivateFileToken({
        fileId: "doc-1",
        userId: "user-1",
        exp,
        sig,
        secret: fileSecret,
        nowEpochSec: now + 301,
      })
    ).toBe(false);
  });
});
