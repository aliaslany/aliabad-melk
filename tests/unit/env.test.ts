import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("Environment validation safety guards", () => {
  it("throws if ALLOW_DEV_OTP_PEEK is enabled in production on a non-localhost SITE_URL", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        SITE_URL: "https://melk.startstar.ir",
        ALLOW_DEV_OTP_PEEK: "true",
      })
    ).toThrow(/ALLOW_DEV_OTP_PEEK/);
  });

  it("allows safe production config with ALLOW_DEV_OTP_PEEK=false", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      SITE_URL: "https://melk.startstar.ir",
      ALLOW_DEV_OTP_PEEK: "false",
      SMS_PROVIDER: "melipayamak",
    });
    expect(env.DEFAULT_TIMEZONE).toBe("Asia/Tehran");
    expect(env.ALLOW_DEV_OTP_PEEK).toBe(false);
    expect(env.SMS_ALLOW_TEXT_FALLBACK).toBe(false);
  });

  it("parses opt-in SMS_ALLOW_TEXT_FALLBACK flag", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      SITE_URL: "https://melk.startstar.ir",
      SMS_PROVIDER: "melipayamak",
      SMS_ALLOW_TEXT_FALLBACK: "true",
    });
    expect(env.SMS_ALLOW_TEXT_FALLBACK).toBe(true);
  });
});
