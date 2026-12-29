import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

const migrationUrl =
  process.env.DATABASE_MIGRATION_URL ??
  process.env.DATABASE_URL ??
  "postgres://localhost:5432/aliabadmelk_dev";

const roleName = process.env.APP_DB_ROLE_NAME ?? "aliabadmelk_app";
const rolePassword = process.env.APP_DB_ROLE_PASSWORD ?? "dev_only_change_me";

if (!/^[a-z_][a-z0-9_]*$/.test(roleName)) {
  throw new Error(`Invalid APP_DB_ROLE_NAME: ${roleName}`);
}

async function main() {
  const sql = postgres(migrationUrl, { max: 1, onnotice: () => {} });
  try {
    // 1. Ensure dedicated non-superuser, NOBYPASSRLS runtime role exists
    const existing = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${roleName}`;
    const escapedPassword = rolePassword.replace(/'/g, "''");
    if (existing.length === 0) {
      await sql.unsafe(
        `CREATE ROLE ${roleName} LOGIN PASSWORD '${escapedPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
      );
      console.log(`Created runtime role ${roleName} (NOBYPASSRLS).`);
    } else {
      await sql.unsafe(
        `ALTER ROLE ${roleName} LOGIN PASSWORD '${escapedPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
      );
      console.log(`Updated runtime role ${roleName} (NOBYPASSRLS).`);
    }

    // 2. Grant least-privilege schema access (audit_logs & access_logs are strictly append-only)
    await sql.unsafe(`GRANT USAGE ON SCHEMA public TO ${roleName}`);
    await sql.unsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${roleName}`
    );
    await sql.unsafe(
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roleName}`
    );
    await sql.unsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${roleName}`
    );
    await sql.unsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${roleName}`
    );

    // Enforce append-only on immutable security/history tables
    for (const immutableTable of [
      "audit_logs",
      "access_logs",
      "assignment_history",
      "case_transfer_history",
      "review_actions",
      "agency_slug_history",
    ]) {
      await sql.unsafe(
        `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE ${immutableTable} FROM ${roleName}`
      );
      await sql.unsafe(
        `GRANT SELECT, INSERT ON TABLE ${immutableTable} TO ${roleName}`
      );
    }

    // 3. Apply versioned RLS policies SQL
    const rlsPath = path.resolve(process.cwd(), "src/db/rls/0001_rls.sql");
    const rlsSql = fs.readFileSync(rlsPath, "utf8");
    await sql.unsafe(rlsSql);

    console.log("Applied RLS policies and least-privilege grants successfully.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("Failed to apply RLS:", err);
  process.exit(1);
});
