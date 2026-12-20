import { sql } from "drizzle-orm";
import type { AppDatabase, DbTransaction } from "@/db";

export type RateLimitResult = {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
};

/**
 * Atomic PostgreSQL fixed-window rate limiter stored in `rate_limits`.
 * Avoids external Redis dependency on single-VPS deployments while remaining safe across restarts.
 */
export async function consumeRateLimit(
  db: AppDatabase | DbTransaction,
  params: {
    key: string;
    limit: number;
    windowSeconds: number;
    now?: Date;
  }
): Promise<RateLimitResult> {
  const now = params.now ?? new Date();
  const nextReset = new Date(now.getTime() + params.windowSeconds * 1000);

  const rows = await db.execute<{ count: number; window_reset_at: Date | string }>(sql`
    INSERT INTO rate_limits (key, count, window_reset_at, updated_at)
    VALUES (${params.key}, 1, ${nextReset.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN rate_limits.window_reset_at <= ${now.toISOString()}::timestamptz THEN 1
        ELSE rate_limits.count + 1
      END,
      window_reset_at = CASE
        WHEN rate_limits.window_reset_at <= ${now.toISOString()}::timestamptz THEN ${nextReset.toISOString()}::timestamptz
        ELSE rate_limits.window_reset_at
      END,
      updated_at = ${now.toISOString()}::timestamptz
    RETURNING count, window_reset_at
  `);

  const row = rows[0];
  if (!row) {
    return { allowed: true, count: 1, retryAfterSeconds: 0 };
  }

  const resetDate =
    row.window_reset_at instanceof Date
      ? row.window_reset_at
      : new Date(row.window_reset_at);
  const count = Number(row.count);
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((resetDate.getTime() - now.getTime()) / 1000)
  );

  return {
    allowed: count <= params.limit,
    count,
    retryAfterSeconds: count <= params.limit ? 0 : retryAfterSeconds,
  };
}
