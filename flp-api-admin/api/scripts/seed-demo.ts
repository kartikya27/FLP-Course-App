// Fills the database with sample courses and live classes for local and demo servers.
// Usage: npm run seed:demo -w api   (safe to run again; it refreshes live class times)
import { loadEnv } from '../src/config/env.js';
import { createDb } from '../src/db/client.js';
import { seedDemoData } from '../src/modules/seed/demo-data.js';

const env = loadEnv();
if (env.APP_ENV === 'production') {
  console.error('Refusing to seed demo data on production (APP_ENV=production).');
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
try {
  const result = await seedDemoData(db);
  console.log(`Demo data ready: ${result.courses} published courses, ${result.liveClasses} live classes.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
