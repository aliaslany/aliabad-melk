const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9).
 */
export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (ch) => String(PERSIAN_DIGITS.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(ARABIC_DIGITS.indexOf(ch)));
}

/**
 * Converts ASCII digits (0-9) to Persian digits (۰-۹).
 */
export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (ch) => PERSIAN_DIGITS[Number(ch)] ?? ch);
}

/**
 * Normalizes Iranian mobile phone numbers to canonical 11-digit format `09xxxxxxxxx`.
 * Returns null if invalid.
 */
export function normalizeIranMobile(input: string): string | null {
  const digits = toEnglishDigits(input).replace(/[\s\-()]/g, "");
  let normalized = digits;

  if (normalized.startsWith("+98")) {
    normalized = "0" + normalized.slice(3);
  } else if (normalized.startsWith("0098")) {
    normalized = "0" + normalized.slice(4);
  } else if (normalized.startsWith("98") && normalized.length === 12) {
    normalized = "0" + normalized.slice(2);
  } else if (normalized.startsWith("9") && normalized.length === 10) {
    normalized = "0" + normalized;
  }

  return /^09\d{9}$/.test(normalized) ? normalized : null;
}

/**
 * Formats an amount in Toman with Persian grouping or compact میلیارد / میلیون labels.
 */
export function formatToman(
  amountToman: number | bigint | null | undefined,
  options?: { compact?: boolean }
): string {
  if (amountToman === null || amountToman === undefined) return "توافقی";
  const num = typeof amountToman === "bigint" ? Number(amountToman) : amountToman;
  if (!Number.isFinite(num) || num <= 0) return "توافقی";

  if (options?.compact) {
    if (num >= 1_000_000_000) {
      const billions = num / 1_000_000_000;
      const formatted = Number.isInteger(billions)
        ? String(billions)
        : billions.toFixed(2).replace(/\.?0+$/, "");
      return `${toPersianDigits(formatted)} میلیارد تومان`;
    }
    if (num >= 1_000_000) {
      const millions = num / 1_000_000;
      const formatted = Number.isInteger(millions)
        ? String(millions)
        : millions.toFixed(1).replace(/\.0$/, "");
      return `${toPersianDigits(formatted)} میلیون تومان`;
    }
  }

  return `${toPersianDigits(Math.round(num).toLocaleString("en-US"))} تومان`;
}

/**
 * Sanitizes an agency slug for `/agency/[slug]`.
 * Only lowercase ASCII letters, digits, and single hyphens are allowed.
 */
export function sanitizeSlug(input: string): string {
  return toEnglishDigits(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}
