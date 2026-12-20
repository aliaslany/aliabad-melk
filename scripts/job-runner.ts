import { closeDb, getDb } from "../src/db";
import { runScheduledJobs } from "../src/modules/jobs/runner";

async function main() {
  const db = getDb();
  const summary = await runScheduledJobs(db);
  console.log(JSON.stringify({ ok: true, timestamp: new Date().toISOString(), ...summary }));
}

main()
  .catch((err) => {
    console.error("Scheduled job runner failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
