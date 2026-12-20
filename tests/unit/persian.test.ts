import { describe, expect, it } from "vitest";
import {
  formatToman,
  normalizeIranMobile,
  sanitizeSlug,
  toEnglishDigits,
  toPersianDigits,
} from "@/lib/persian";

describe("Persian normalization & formatting utilities", () => {
  it("converts Persian and Arabic-Indic digits to ASCII and back", () => {
    expect(toEnglishDigits("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(toEnglishDigits("٠٩١٢٣٤٥٦٧٨٩")).toBe("09123456789");
    expect(toPersianDigits("1405")).toBe("۱۴۰۵");
  });

  it("normalizes valid Iranian mobile numbers and rejects invalid ones", () => {
    expect(normalizeIranMobile("۰۹۱۱-۱۲۳-۴۵۶۷")).toBe("09111234567");
    expect(normalizeIranMobile("+98 911 123 4567")).toBe("09111234567");
    expect(normalizeIranMobile("00989111234567")).toBe("09111234567");
    expect(normalizeIranMobile("9111234567")).toBe("09111234567");
    expect(normalizeIranMobile("02112345678")).toBeNull();
    expect(normalizeIranMobile("abc")).toBeNull();
  });

  it("formats Toman values cleanly", () => {
    expect(formatToman(0)).toBe("توافقی");
    expect(formatToman(2_500_000_000, { compact: true })).toBe("۲.۵ میلیارد تومان");
    expect(formatToman(450_000_000, { compact: true })).toBe("۴۵۰ میلیون تومان");
  });

  it("sanitizes agency slugs safely", () => {
    expect(sanitizeSlug("  My Agency -- ۰۱! ")).toBe("my-agency-01");
  });
});
