import jalaali from "jalaali-js";
import { toPersianDigits } from "./persian";

export const APP_TIMEZONE = "Asia/Tehran";
export const RESPONSE_SLA_HOURS = 24;

export const HANDLING_DURATION_CODES = [
  "3D",
  "7D",
  "15D",
  "1M",
  "2M",
  "3M",
  "6M",
] as const;

export type HandlingDurationCode = (typeof HANDLING_DURATION_CODES)[number];

export const HANDLING_DURATION_LABELS_FA: Record<HandlingDurationCode, string> = {
  "3D": "۳ روز",
  "7D": "۷ روز",
  "15D": "۱۵ روز",
  "1M": "۱ ماه",
  "2M": "۲ ماه",
  "3M": "۳ ماه",
  "6M": "۶ ماه",
};

const JALALI_MONTH_NAMES_FA = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

type WallClockParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const tehranFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/**
 * Extracts wall-clock date/time parts in `Asia/Tehran`.
 */
export function getTehranParts(date: Date): WallClockParts {
  const parts = tehranFormatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type)?.value;
    return found ? Number(found) : 0;
  };
  return {
    year: lookup("year"),
    month: lookup("month"),
    day: lookup("day"),
    hour: lookup("hour"),
    minute: lookup("minute"),
    second: lookup("second"),
  };
}

/**
 * Converts wall-clock date/time in `Asia/Tehran` to a UTC Date instant.
 * Performs two-pass offset adjustment so DST transitions are handled cleanly.
 */
export function tehranWallClockToUtc(parts: WallClockParts): Date {
  const utcGuessMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const firstSeen = getTehranParts(new Date(utcGuessMs));
  const firstSeenAsUtcMs = Date.UTC(
    firstSeen.year,
    firstSeen.month - 1,
    firstSeen.day,
    firstSeen.hour,
    firstSeen.minute,
    firstSeen.second
  );
  const offsetMs = firstSeenAsUtcMs - utcGuessMs;
  const adjustedMs = utcGuessMs - offsetMs;

  // Second pass handles boundary instants around any historical offset change
  const secondSeen = getTehranParts(new Date(adjustedMs));
  const secondSeenAsUtcMs = Date.UTC(
    secondSeen.year,
    secondSeen.month - 1,
    secondSeen.day,
    secondSeen.hour,
    secondSeen.minute,
    secondSeen.second
  );
  const finalOffsetMs = secondSeenAsUtcMs - adjustedMs;
  return new Date(utcGuessMs - finalOffsetMs);
}

/**
 * Timer A (Independent): 24/7 calendar-hour Office Response SLA starting at `requestReceivedAt`.
 * Viewing/opening the request does NOT satisfy or pause this clock.
 */
export function computeResponseDeadline(
  requestReceivedAt: Date,
  hours = RESPONSE_SLA_HOURS
): Date {
  return new Date(requestReceivedAt.getTime() + hours * 3_600_000);
}

/**
 * Adds Jalali (Solar Hijri) calendar months with end-of-month clamping.
 * Example: Shahrivar 31 + 1M => Mehr 30; Bahman 30 + 1M => Esfand 29 (or 30 in leap year).
 */
export function addJalaliMonths(
  jy: number,
  jm: number,
  jd: number,
  monthsToAdd: number
): { jy: number; jm: number; jd: number } {
  const totalMonths = (jm - 1) + monthsToAdd;
  const targetYear = jy + Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDayInMonth = jalaali.jalaaliMonthLength(targetYear, targetMonth);
  return {
    jy: targetYear,
    jm: targetMonth,
    jd: Math.min(jd, maxDayInMonth),
  };
}

/**
 * Timer B (Independent): Customer-chosen Handling Duration starting ONLY when the office formally ACCEPTs.
 * - Day durations (`3D`, `7D`, `15D`) add exact multiples of 24 hours.
 * - Month durations (`1M`, `2M`, `3M`, `6M`) add Jalali calendar months in `Asia/Tehran`
 *   with end-of-month clamping, preserving the local wall-clock time-of-day.
 */
export function computeHandlingExpiry(
  acceptedAt: Date,
  durationCode: HandlingDurationCode
): Date {
  switch (durationCode) {
    case "3D":
      return new Date(acceptedAt.getTime() + 3 * 86_400_000);
    case "7D":
      return new Date(acceptedAt.getTime() + 7 * 86_400_000);
    case "15D":
      return new Date(acceptedAt.getTime() + 15 * 86_400_000);
    case "1M":
    case "2M":
    case "3M":
    case "6M": {
      const months = Number(durationCode.slice(0, -1));
      const local = getTehranParts(acceptedAt);
      const j = jalaali.toJalaali(local.year, local.month, local.day);
      const nextJ = addJalaliMonths(j.jy, j.jm, j.jd, months);
      const nextG = jalaali.toGregorian(nextJ.jy, nextJ.jm, nextJ.jd);
      return tehranWallClockToUtc({
        year: nextG.gy,
        month: nextG.gm,
        day: nextG.gd,
        hour: local.hour,
        minute: local.minute,
        second: local.second,
      });
    }
  }
}

/**
 * Computes the timestamp when the 24h pre-expiry reminder SMS should fire.
 */
export function computeHandlingReminderAt(handlingExpiresAt: Date): Date {
  return new Date(handlingExpiresAt.getTime() - 24 * 3_600_000);
}

/**
 * Formats a UTC Date as a readable Persian Jalali string in `Asia/Tehran`.
 */
export function formatJalaliDateTime(date: Date, options?: { includeTime?: boolean }): string {
  const local = getTehranParts(date);
  const j = jalaali.toJalaali(local.year, local.month, local.day);
  const monthName = JALALI_MONTH_NAMES_FA[j.jm - 1] ?? String(j.jm);
  const datePart = `${toPersianDigits(j.jd)} ${monthName} ${toPersianDigits(j.jy)}`;
  if (!options?.includeTime) return datePart;
  const hh = String(local.hour).padStart(2, "0");
  const mm = String(local.minute).padStart(2, "0");
  return `${datePart}، ساعت ${toPersianDigits(hh)}:${toPersianDigits(mm)}`;
}

/**
 * Formats remaining time between `now` and `deadline` in Persian.
 */
export function formatRemainingTimeFa(deadline: Date, now: Date = new Date()): string {
  const diffMs = deadline.getTime() - now.getTime();
  if (diffMs <= 0) return "پایان‌یافته";
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${toPersianDigits(days)} روز و ${toPersianDigits(hours)} ساعت`;
  }
  if (hours > 0) {
    return `${toPersianDigits(hours)} ساعت و ${toPersianDigits(minutes)} دقیقه`;
  }
  return `${toPersianDigits(Math.max(1, minutes))} دقیقه`;
}
