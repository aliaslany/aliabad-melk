import { describe, expect, it } from "vitest";
import {
  addJalaliMonths,
  computeHandlingExpiry,
  computeHandlingReminderAt,
  computeResponseDeadline,
  formatJalaliDateTime,
  getTehranParts,
  tehranWallClockToUtc,
} from "@/lib/timers";

describe("Independent Dual Timers (24/7 SLA + Jalali Asia/Tehran)", () => {
  it("computes exact 24 calendar-hour office response deadline", () => {
    const receivedAt = new Date("2026-09-22T08:30:00Z"); // 12:00 Tehran
    const deadline = computeResponseDeadline(receivedAt);
    expect(deadline.getTime() - receivedAt.getTime()).toBe(24 * 3_600_000);
  });

  it("computes exact day-based handling durations starting from acceptedAt", () => {
    const acceptedAt = new Date("2026-10-01T10:00:00Z");
    expect(computeHandlingExpiry(acceptedAt, "3D").getTime() - acceptedAt.getTime()).toBe(
      3 * 86_400_000
    );
    expect(computeHandlingExpiry(acceptedAt, "7D").getTime() - acceptedAt.getTime()).toBe(
      7 * 86_400_000
    );
    expect(computeHandlingExpiry(acceptedAt, "15D").getTime() - acceptedAt.getTime()).toBe(
      15 * 86_400_000
    );
  });

  it("clamps Jalali month ends properly (Shahrivar 31 + 1M => Mehr 30)", () => {
    expect(addJalaliMonths(1405, 6, 31, 1)).toEqual({ jy: 1405, jm: 7, jd: 30 });
    expect(addJalaliMonths(1405, 6, 31, 6)).toEqual({ jy: 1405, jm: 12, jd: 29 }); // 1405 is non-leap
  });

  it("handles Esfand leap year vs non-leap year clamping correctly", () => {
    // 1403 is a Jalali leap year (Esfand has 30 days); 1404 & 1405 are non-leap (29 days)
    expect(addJalaliMonths(1403, 11, 30, 1)).toEqual({ jy: 1403, jm: 12, jd: 30 });
    expect(addJalaliMonths(1404, 11, 30, 1)).toEqual({ jy: 1404, jm: 12, jd: 29 });
    expect(addJalaliMonths(1405, 11, 30, 1)).toEqual({ jy: 1405, jm: 12, jd: 29 });
  });

  it("preserves Asia/Tehran wall-clock time across Jalali month addition", () => {
    // 1405/06/31 15:45 Tehran (2026-09-22T12:15:00Z)
    const acceptedAt = tehranWallClockToUtc({
      year: 2026,
      month: 9,
      day: 22,
      hour: 15,
      minute: 45,
      second: 0,
    });
    const expiresAt = computeHandlingExpiry(acceptedAt, "1M");
    const tehranParts = getTehranParts(expiresAt);
    expect(tehranParts.hour).toBe(15);
    expect(tehranParts.minute).toBe(45);
    expect(formatJalaliDateTime(expiresAt, { includeTime: true })).toContain("۳۰ مهر ۱۴۰۵");
  });

  it("computes 24h pre-expiry reminder timestamp", () => {
    const expiresAt = new Date("2026-10-22T12:15:00Z");
    const reminderAt = computeHandlingReminderAt(expiresAt);
    expect(expiresAt.getTime() - reminderAt.getTime()).toBe(24 * 3_600_000);
  });
});
