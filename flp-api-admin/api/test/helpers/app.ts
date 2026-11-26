import { buildApp, type App, type BuildAppOptions } from '../../src/app.js';
import type { Db } from '../../src/db/client.js';
import { createTokenVerifier, type TokenVerifier } from '../../src/lib/token-verifier.js';
import {
  createCompositeVerifier,
  createDemoAuth,
  createLocalAuthUserProvisioner,
  createLocalAuthUserRemover,
} from '../../src/modules/auth/demo-auth.js';
import { createTestDb } from '../setup/db.js';
import { createTestKeys, TEST_ISSUER, type TestKeys } from './tokens.js';

export interface TestContext {
  app: App;
  db: Db;
  keys: TestKeys;
  close(): Promise<void>;
}

export const TEST_DEMO_SECRET = 'test-demo-secret-that-is-at-least-32-chars';

export interface TestContextOptions extends Partial<Omit<BuildAppOptions, 'db' | 'verifyToken'>> {
  verifyToken?: TokenVerifier;
  // Turns on demo OTP login with this code.
  demoOtpCode?: string;
  // Turns on demo admin login with these credentials.
  demoAdmin?: { email: string; password: string };
  // Turns on demo teacher login with this shared password.
  demoTeacherPassword?: string;
}

export async function createTestContext(opts: TestContextOptions = {}): Promise<TestContext> {
  const { verifyToken, demoOtpCode, demoAdmin, demoTeacherPassword, ...services } = opts;
  const db = createTestDb();
  const keys = await createTestKeys();
  const supabaseVerifier =
    verifyToken ?? createTokenVerifier({ issuer: TEST_ISSUER, jwks: keys.jwks });
  const demo =
    demoOtpCode || demoAdmin || demoTeacherPassword
      ? {
          auth: createDemoAuth({ secret: TEST_DEMO_SECRET }),
          otpCode: demoOtpCode,
          admin: demoAdmin,
          teacherPassword: demoTeacherPassword,
        }
      : undefined;
  const app = await buildApp({
    db,
    verifyToken: createCompositeVerifier({ supabase: supabaseVerifier, demo: demo?.auth }),
    provisionAuthUser: createLocalAuthUserProvisioner(db),
    deleteAuthUser: createLocalAuthUserRemover(db),
    demo,
    ...services,
  });

  return {
    app,
    db,
    keys,
    close: async () => {
      await app.close();
      await db.$client.end();
    },
  };
}
