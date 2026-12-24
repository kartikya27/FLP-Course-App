import { createClient } from '@supabase/supabase-js';
import { createRemoteJWKSet } from 'jose';
import { buildApp } from './app.js';
import { loadEnv, type Env } from './config/env.js';
import { createDb, type Db } from './db/client.js';
import { parseIntegrationKeys } from './lib/integration-keys.js';
import { normalizeIndianPhone } from './lib/phone.js';
import { createTokenVerifier } from './lib/token-verifier.js';
import type { CodeLogin, DemoLogin } from './modules/auth/auth.routes.js';
import type { AppConfig } from './modules/app-config/app-config.routes.js';
import { mailerFromEnv, otpChannelsFromEnv } from './modules/messaging/setup.js';
import { createClaudeQuizAi } from './modules/quiz/quiz-ai.js';
import { startJobs } from './jobs/index.js';
import { createBunnyStream } from './modules/bunny/bunny-stream.js';
import { createBunnyPlayback, createSamplePlayback } from './modules/learning/playback.js';
import { createBunnyStorage } from './modules/files/bunny-storage.js';
import { createFcmSender } from './modules/notifications/push.js';
import { createZoomApi } from './modules/zoom/zoom-api.js';
import { createZoomSigner } from './modules/live/zoom.js';
import { createRazorpay } from './modules/orders/razorpay.js';
import {
  createApiAuth,
  createCompositeVerifier,
  createDemoAuth,
  createLocalAuthUserProvisioner,
  createLocalAuthUserRemover,
  createSupabaseAuthUserProvisioner,
  authUserLookup,
  createSupabaseAuthUserRemover,
  createSupabaseStaffPasswordSetter,
  type DeleteAuthUser,
  type ProvisionAuthUser,
  type SetStaffPassword,
} from './modules/auth/demo-auth.js';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const authUrl = `${env.SUPABASE_URL}/auth/v1`;

// A local database has the auth.users stand-in; a hosted one is Supabase's, so new users must be
// created through the Supabase admin API (which needs the service-role key).
function authUserProvisioner(env: Env, db: Db): ProvisionAuthUser | undefined {
  const host = new URL(env.DATABASE_URL).hostname;
  if (host === 'localhost' || host === '127.0.0.1') return createLocalAuthUserProvisioner(db);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  return createSupabaseAuthUserProvisioner(
    createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    authUserLookup(db),
  );
}

// Same choice as above, for removing logins.
function authUserRemover(env: Env, db: Db): DeleteAuthUser | undefined {
  const host = new URL(env.DATABASE_URL).hostname;
  if (host === 'localhost' || host === '127.0.0.1') return createLocalAuthUserRemover(db);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  return createSupabaseAuthUserRemover(
    createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  );
}

// Passwords live in Supabase; the local stand-in table has none, so there is nothing to reset there.
function staffPasswordSetter(env: Env): SetStaffPassword | undefined {
  const host = new URL(env.DATABASE_URL).hostname;
  if (host === 'localhost' || host === '127.0.0.1' || !env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  return createSupabaseStaffPasswordSetter(
    createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  );
}

function demoLogin(env: Env, provision: ProvisionAuthUser | undefined): DemoLogin | undefined {
  const admin =
    env.DEMO_ADMIN_EMAIL && env.DEMO_ADMIN_PASSWORD
      ? { email: env.DEMO_ADMIN_EMAIL, password: env.DEMO_ADMIN_PASSWORD }
      : undefined;
  const teacherPassword = env.DEMO_TEACHER_PASSWORD;
  if (!env.DEMO_AUTH_SECRET || (!env.DEMO_OTP_CODE && !admin && !teacherPassword)) return undefined;
  if (!provision) throw new Error('Demo login on a hosted database needs SUPABASE_SERVICE_ROLE_KEY');
  return {
    auth: createDemoAuth({ secret: env.DEMO_AUTH_SECRET }),
    otpCode: env.DEMO_OTP_CODE,
    admin,
    teacherPassword,
  };
}

const provisionAuthUser = authUserProvisioner(env, db);
const demo = demoLogin(env, provisionAuthUser);
// The app's log exists only once the app is built, before anything is sent.
const mailer = mailerFromEnv(env, (failure) => app.log.warn(failure, 'Email provider failed; trying the next one if there is one'));
const otpChannels = otpChannelsFromEnv(env);
// Codes the API sends itself: students by WhatsApp or SMS, staff by email (Meta, Zoho CPaaS, Gmail).
const reviewPhone = env.REVIEW_PHONE ? normalizeIndianPhone(env.REVIEW_PHONE) : null;
const login: CodeLogin | undefined =
  env.AUTH_TOKEN_SECRET && (otpChannels.length > 0 || mailer || reviewPhone)
    ? {
        auth: createApiAuth({ secret: env.AUTH_TOKEN_SECRET }),
        secret: env.AUTH_TOKEN_SECRET,
        otpChannels,
        mailer,
        maxSendsPerHour: env.OTP_MAX_SENDS_PER_HOUR,
        review: reviewPhone && env.REVIEW_OTP_CODE ? { phone: reviewPhone, code: env.REVIEW_OTP_CODE } : undefined,
      }
    : undefined;
if (login && !provisionAuthUser) throw new Error('Login codes on a hosted database need SUPABASE_SERVICE_ROLE_KEY');
const corsOrigins = env.CORS_ORIGINS.split(',').map((origin) => origin.trim());
const quizAi = env.ANTHROPIC_API_KEY ? createClaudeQuizAi({ apiKey: env.ANTHROPIC_API_KEY, model: env.QUIZ_AI_MODEL }) : undefined;
// Links in emails point at the admin panel: its own setting, else the first non-local CORS origin.
const adminPanelUrl = env.ADMIN_PANEL_URL ?? corsOrigins.find((origin) => !/localhost|127\.0\.0\.1/.test(origin));
const appConfig: AppConfig = {
  support: {
    email: env.SUPPORT_EMAIL ?? null,
    phone: env.SUPPORT_PHONE ?? null,
    whatsapp: env.SUPPORT_WHATSAPP ?? null,
    website: env.SUPPORT_WEBSITE ?? null,
    hours: env.SUPPORT_HOURS ?? null,
  },
  minAppVersion: env.MIN_APP_VERSION ?? null,
  updateUrl: env.APP_UPDATE_URL ?? null,
};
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
const zoomApi =
  env.ZOOM_ACCOUNT_ID && env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET
    ? createZoomApi({
        accountId: env.ZOOM_ACCOUNT_ID,
        clientId: env.ZOOM_CLIENT_ID,
        clientSecret: env.ZOOM_CLIENT_SECRET,
        defaultHost: env.ZOOM_DEFAULT_HOST,
      })
    : undefined;
const bunny =
  env.BUNNY_STREAM_LIBRARY_ID && env.BUNNY_STREAM_API_KEY
    ? createBunnyStream({ libraryId: env.BUNNY_STREAM_LIBRARY_ID, apiKey: env.BUNNY_STREAM_API_KEY })
    : undefined;
// Signed Bunny playback once configured; until then non-production plays a sample stream.
const playback =
  env.BUNNY_STREAM_CDN_HOST && env.BUNNY_STREAM_TOKEN_KEY
    ? createBunnyPlayback({
        cdnHost: env.BUNNY_STREAM_CDN_HOST,
        tokenKey: env.BUNNY_STREAM_TOKEN_KEY,
        referer: env.BUNNY_STREAM_REFERER === 'off' ? undefined : env.BUNNY_STREAM_REFERER,
      })
    : env.APP_ENV === 'production'
      ? undefined
      : createSamplePlayback(env.SAMPLE_VIDEO_URL);

const storage =
  env.BUNNY_STORAGE_ZONE && env.BUNNY_STORAGE_ACCESS_KEY
    ? createBunnyStorage({
        zone: env.BUNNY_STORAGE_ZONE,
        accessKey: env.BUNNY_STORAGE_ACCESS_KEY,
        region: env.BUNNY_STORAGE_REGION,
      })
    : undefined;
const push =
  env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
    ? createFcmSender({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        // Hosting panels keep a multi-line key on one line, with "\n" for each line break.
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      })
    : undefined;

const app = await buildApp({
  db,
  demo,
  login,
  mailer,
  adminPanelUrl,
  appConfig,
  quizAi,
  provisionAuthUser,
  integrationKeys: env.INTEGRATION_KEY_HASHES ? parseIntegrationKeys(env.INTEGRATION_KEY_HASHES) : undefined,
  setStaffPassword: staffPasswordSetter(env),
  deleteAuthUser: authUserRemover(env, db),
  payments,
  zoom,
  zoomApi,
  zoomWebhookSecret: env.ZOOM_WEBHOOK_SECRET,
  bunny,
  playback,
  storage,
  push,
  verifyToken: createCompositeVerifier({
    demo: demo?.auth,
    api: login?.auth,
    supabase: createTokenVerifier({
      issuer: authUrl,
      jwks: createRemoteJWKSet(new URL(`${authUrl}/.well-known/jwks.json`)),
    }),
  }),
  logger: env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : true,
  corsOrigins,
  trustProxy:
    env.TRUST_PROXY === undefined
      ? env.NODE_ENV === 'production'
        ? 1
        : false
      : env.TRUST_PROXY === 'true' || (env.TRUST_PROXY !== 'false' && Number(env.TRUST_PROXY)),
});
const stopJobs = startJobs({ db, zoom: zoomApi, bunny, notifier: app.notifier, quizAi, log: app.log });
app.addHook('onClose', async () => {
  stopJobs();
  await db.$client.end();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

for (const name of ['DEMO_ADMIN_PASSWORD', 'DEMO_TEACHER_PASSWORD', 'DEMO_ADMIN_EMAIL'] as const) {
  const value = env[name];
  if (value && value !== value.trim()) app.log.warn(`${name} starts or ends with a space; logins must include it`);
}

app.log.info(
  {
    appEnv: env.APP_ENV,
    demoOtp: Boolean(demo?.otpCode),
    demoAdmin: Boolean(demo?.admin),
    demoTeacher: Boolean(demo?.teacherPassword),
    loginCodes: login ? otpChannels.map((c) => c.provider).join(' → ') || 'email only' : 'off',
    email: mailer ? mailer.provider : 'off',
    quizAi: quizAi ? (env.QUIZ_AI_MODEL ?? 'claude-opus-5-5') : 'off',
    payments: payments ? (payments.keyId.startsWith('rzp_test_') ? 'razorpay test mode' : 'razorpay live') : 'off',
    webhook: Boolean(payments?.verifyWebhookSignature),
    zoomSdk: Boolean(zoom),
    zoomMeetings: Boolean(zoomApi),
    zoomWebhook: Boolean(env.ZOOM_WEBHOOK_SECRET),
    recordingsToBunny: Boolean(bunny),
    playback: env.BUNNY_STREAM_CDN_HOST ? 'bunny' : playback ? 'sample stream' : 'off',
    pdfStorage: Boolean(storage),
    pushNotifications: Boolean(push),
    integration: Boolean(env.INTEGRATION_KEY_HASHES),
  },
  'Services',
);

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
