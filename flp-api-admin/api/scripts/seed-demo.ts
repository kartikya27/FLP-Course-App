// Fills the database with sample courses and live classes for local and demo servers.
// Usage: npm run seed:demo -w api   (safe to run again; it refreshes live class times)
import { loadEnv } from '../src/config/env.js';
import { createDb } from '../src/db/client.js';
import { createLocalAuthUserProvisioner } from '../src/modules/auth/demo-auth.js';
import { seedDemoData } from '../src/modules/seed/demo-data.js';

const env = loadEnv();
if (env.APP_ENV === 'production') {
  console.error('Refusing to seed demo data on production (APP_ENV=production).');
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
// Demo students and teacher logins need auth users; locally the auth.users stand-in provides them.
const host = new URL(env.DATABASE_URL).hostname;
const provision = host === 'localhost' || host === '127.0.0.1' ? createLocalAuthUserProvisioner(db) : undefined;
try {
  const result = await seedDemoData(db, { provision });
  console.log(
    `Demo data ready: ${result.courses} published courses, ${result.liveClasses} live classes, ${result.teachers} teachers` +
      (result.batch
        ? `, a batch with ${result.batch.members} students and ${result.batch.sessions} classes.`
        : '. (Batch skipped: it needs a local database.)'),
  );
  console.log('Logins: admin@flp.com / admin1234 · teacher@flp.com / teacher1234 · student 9876543210 with OTP 123456');
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
