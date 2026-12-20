import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DbSchema = typeof schema;
export type AppDatabase = PostgresJsDatabase<DbSchema>;
export type DbTransaction = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

export type DbContext = {
  userId?: string | null;
  agencyId?: string | null;
  agencyRole?: "AGENCY_MANAGER" | "AGENT" | null;
  isCentralAdmin?: boolean;
  isSystemJob?: boolean;
  isBreakGlass?: boolean;
};

let cachedClient: postgres.Sql | null = null;
let cachedDb: AppDatabase | null = null;

export function createDb(connectionString: string, max = 10): {
  client: postgres.Sql;
  db: AppDatabase;
} {
  const client = postgres(connectionString, {
    max,
    prepare: false,
  });
  const db = drizzle(client, { schema });
  return { client, db };
}

export function getDb(): AppDatabase {
  if (!cachedDb) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL environment variable is required.");
    }
    const created = createDb(url);
    cachedClient = created.client;
    cachedDb = created.db;
  }
  return cachedDb;
}

export async function closeDb(): Promise<void> {
  if (cachedClient) {
    await cachedClient.end({ timeout: 5 });
    cachedClient = null;
    cachedDb = null;
  }
}

/**
 * Runs a callback inside a PostgreSQL transaction with transaction-local RLS context variables.
 * Uses `set_config(..., true)` so context is automatically discarded on commit/rollback.
 */
export async function withDbContext<T>(
  database: AppDatabase,
  ctx: DbContext,
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`SELECT
      set_config('app.user_id', ${ctx.userId ?? ""}, true),
      set_config('app.agency_id', ${ctx.agencyId ?? ""}, true),
      set_config('app.agency_role', ${ctx.agencyRole ?? ""}, true),
      set_config('app.is_central_admin', ${ctx.isCentralAdmin ? "true" : "false"}, true),
      set_config('app.is_system_job', ${ctx.isSystemJob ? "true" : "false"}, true),
      set_config('app.is_break_glass', ${ctx.isBreakGlass ? "true" : "false"}, true)
    `);
    return fn(tx);
  });
}
