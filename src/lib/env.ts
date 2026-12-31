import { z } from "zod";

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  SITE_URL: z.string().url().default("http://localhost:3001"),
  DEFAULT_TIMEZONE: z.string().min(1).default("Asia/Tehran"),

  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_MIGRATION_URL: z.string().min(1).optional(),
  APP_DB_ROLE_NAME: z.string().regex(/^[a-z_][a-z0-9_]*$/).default("aliabadmelk_app"),
  APP_DB_ROLE_PASSWORD: optionalNonEmpty,

  SESSION_SECRET: z.string().min(16).optional(),
  OTP_PEPPER: z.string().min(16).optional(),
  DATA_ENCRYPTION_KEY: z.string().optional(),
  FILE_URL_SIGNING_SECRET: z.string().min(16).optional(),

  PRIVATE_STORAGE_DIR: z.string().default("./var/private-docs"),
  PUBLIC_MEDIA_DIR: z.string().default("./var/public-media"),

  SMS_PROVIDER: z.enum(["mock", "melipayamak"]).default("mock"),
  MELIPAYAMAK_USERNAME: optionalNonEmpty,
  MELIPAYAMAK_PASSWORD: optionalNonEmpty,
  MELIPAYAMAK_API_KEY: optionalNonEmpty,
  MELIPAYAMAK_FROM_NUMBER: optionalNonEmpty,
  MELIPAYAMAK_BASE_URL: z
    .string()
    .url()
    .default("https://rest.payamak-panel.com/api/SendSMS"),
  MELIPAYAMAK_OTP_BODY_ID: optionalNonEmpty,
  SMS_ALLOW_TEXT_FALLBACK: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  ALLOW_DEV_OTP_PEEK: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  NEXT_PUBLIC_MAP_TILE_URL: z
    .string()
    .url()
    .default("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"),
  NEXT_PUBLIC_MAP_ATTRIBUTION: z
    .string()
    .default("© OpenStreetMap contributors"),

  SEED_CENTRAL_ADMIN_PHONE: optionalNonEmpty,
  SEED_CENTRAL_ADMIN_NAME: z.string().default("مدیریت مرکزی علی‌آباد ملک"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(raw);

  if (parsed.ALLOW_DEV_OTP_PEEK) {
    const hostname = new URL(parsed.SITE_URL).hostname;
    const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
    if (parsed.NODE_ENV === "production" && !isLocal) {
      throw new Error(
        "ALLOW_DEV_OTP_PEEK must never be true on a non-localhost production SITE_URL."
      );
    }
  }

  return parsed;
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function requireEnvValue<K extends keyof AppEnv>(
  key: K,
  env: AppEnv = getEnv()
): NonNullable<AppEnv[K]> {
  const val = env[key];
  if (val === undefined || val === null || val === "") {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return val as NonNullable<AppEnv[K]>;
}
