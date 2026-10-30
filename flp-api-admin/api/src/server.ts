import { createClient } from '@supabase/supabase-js';
import { createRemoteJWKSet } from 'jose';
import { buildApp } from './app.js';
import { loadEnv, type Env } from './config/env.js';
import { createDb, type Db } from './db/client.js';
import { createTokenVerifier } from './lib/token-verifier.js';
import type { DemoLogin } from './modules/auth/auth.routes.js';
import { createSamplePlayback } from './modules/learning/playback.js';
import { createZoomSigner } from './modules/live/zoom.js';
import { createRazorpay } from './modules/orders/razorpay.js';
import {
  createCompositeVerifier,
  createDemoAuth,
  createLocalAuthUserProvisioner,
  createSupabaseAuthUserProvisioner,
} from './modules/auth/demo-auth.js';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const authUrl = `${env.SUPABASE_URL}/auth/v1`;

// A local database has the auth.users stand-in; a hosted one is Supabase's, so demo accounts
// must be created through the Supabase admin API.
function demoLogin(env: Env, db: Db): DemoLogin | undefined {
  if (!env.DEMO_OTP_CODE || !env.DEMO_AUTH_SECRET) return undefined;
  const host = new URL(env.DATABASE_URL).hostname;
  const isLocalDb = host === 'localhost' || host === '127.0.0.1';
  if (!isLocalDb && !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Demo OTP on a hosted database needs SUPABASE_SERVICE_ROLE_KEY');
  }
  return {
    auth: createDemoAuth({ code: env.DEMO_OTP_CODE, secret: env.DEMO_AUTH_SECRET }),
    provisionAuthUser: isLocalDb
      ? createLocalAuthUserProvisioner(db)
      : createSupabaseAuthUserProvisioner(
          createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
            auth: { persistSession: false, autoRefreshToken: false },
          }),
        ),
  };
}

const demo = demoLogin(env, db);
const payments =
  env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
    ? createRazorpay({
        keyId: env.RAZORPAY_KEY_ID,
        keySecret: env.RAZORPAY_KEY_SECRET,
        webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      })
    : undefined;
const zoom =
  env.ZOOM_SDK_KEY && env.ZOOM_SDK_SECRET
    ? createZoomSigner({ sdkKey: env.ZOOM_SDK_KEY, sdkSecret: env.ZOOM_SDK_SECRET })
    : undefined;
// Bunny Stream signing comes later; until then non-production plays a sample stream.
const playback = env.APP_ENV === 'production' ? undefined : createSamplePlayback(env.SAMPLE_VIDEO_URL);

const app = await buildApp({
  db,
  demo,
  payments,
  zoom,
  playback,
  verifyToken: createCompositeVerifier({
    demo: demo?.auth,
    supabase: createTokenVerifier({
      issuer: authUrl,
      jwks: createRemoteJWKSet(new URL(`${authUrl}/.well-known/jwks.json`)),
    }),
  }),
  logger: env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : true,
  corsOrigins: env.CORS_ORIGINS.split(',').map((origin) => origin.trim()),
});
app.addHook('onClose', async () => {
  await db.$client.end();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

app.log.info(
  {
    appEnv: env.APP_ENV,
    demoOtp: Boolean(demo),
    payments: payments ? (payments.keyId.startsWith('rzp_test_') ? 'razorpay test mode' : 'razorpay live') : 'off',
    webhook: Boolean(payments?.verifyWebhookSignature),
    zoom: Boolean(zoom),
    playback: playback ? 'sample stream' : 'off',
  },
  'Services',
);

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
