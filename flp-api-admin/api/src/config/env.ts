import { z } from 'zod';

// A blank value (as in a fresh copy of .env.example) counts as not set.
const blankToUndefined = (value: unknown) => (value === '' ? undefined : value);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Where this server runs. Demo OTP is refused on production.
    APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(4000),
    // Comma-separated list of origins allowed to call the API from a browser (the admin panel).
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    DATABASE_URL: z.url(),
    SUPABASE_URL: z.url(),
    // Server only. Needed by the seed script, demo OTP sign-ups on Supabase, and admin user management.
    SUPABASE_SERVICE_ROLE_KEY: optional(z.string()),
    // Demo OTP: any Indian number logs in with this code (local and demo servers only).
    DEMO_OTP_CODE: optional(z.string().regex(/^\d{6}$/, 'DEMO_OTP_CODE must be 6 digits')),
    DEMO_AUTH_SECRET: optional(z.string().min(32, 'DEMO_AUTH_SECRET must be at least 32 characters')),
    // Demo admin login for the admin panel (local and demo servers only).
    DEMO_ADMIN_EMAIL: optional(z.email()),
    DEMO_ADMIN_PASSWORD: optional(z.string().min(8, 'DEMO_ADMIN_PASSWORD must be at least 8 characters')),
    // Every active teacher with an email logs in to the admin panel with this password (local and demo only).
    DEMO_TEACHER_PASSWORD: optional(z.string().min(8, 'DEMO_TEACHER_PASSWORD must be at least 8 characters')),
    RAZORPAY_KEY_ID: optional(z.string()),
    RAZORPAY_KEY_SECRET: optional(z.string()),
    RAZORPAY_WEBHOOK_SECRET: optional(z.string()),
    // Zoom Meeting SDK (students join inside the app).
    ZOOM_SDK_KEY: optional(z.string()),
    ZOOM_SDK_SECRET: optional(z.string()),
    // Zoom Server-to-Server OAuth app: creates, ends and records class meetings.
    ZOOM_ACCOUNT_ID: optional(z.string()),
    ZOOM_CLIENT_ID: optional(z.string()),
    ZOOM_CLIENT_SECRET: optional(z.string()),
    // Zoom user (email) that hosts meetings for teachers without their own Zoom user.
    ZOOM_DEFAULT_HOST: optional(z.string()),
    // Secret token of the same app's webhook (recording.completed).
    ZOOM_WEBHOOK_SECRET: optional(z.string()),
    // Bunny Stream library that stores lesson videos and class recordings.
    BUNNY_STREAM_LIBRARY_ID: optional(z.string()),
    BUNNY_STREAM_API_KEY: optional(z.string()),
    // Bunny CDN host of that library (e.g. vz-xxxx.b-cdn.net) and its token authentication key.
    BUNNY_STREAM_CDN_HOST: optional(z.string()),
    BUNNY_STREAM_TOKEN_KEY: optional(z.string()),
    // Set when the Stream library blocks direct access unless the Referer is on its allowed list.
    BUNNY_STREAM_REFERER: optional(z.url()),
    // Bunny Storage zone that keeps lesson PDFs private: its name, its password (FTP & API access),
    // and its main region code when not Falkenstein (e.g. sg, ny, uk).
    BUNNY_STORAGE_ZONE: optional(z.string()),
    BUNNY_STORAGE_ACCESS_KEY: optional(z.string()),
    BUNNY_STORAGE_REGION: optional(z.string()),
    // Firebase service account for push notifications (from its JSON key: project_id,
    // client_email, private_key — the key with its \n line breaks kept as written).
    FIREBASE_PROJECT_ID: optional(z.string()),
    FIREBASE_CLIENT_EMAIL: optional(z.string()),
    FIREBASE_PRIVATE_KEY: optional(z.string()),
    // Played for every video lesson outside production until Bunny Stream is configured.
    SAMPLE_VIDEO_URL: z.url().default('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'),
  })
  .superRefine((env, ctx) => {
    if (Boolean(env.BUNNY_STORAGE_ZONE) !== Boolean(env.BUNNY_STORAGE_ACCESS_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['BUNNY_STORAGE_ACCESS_KEY'], message: 'Set both BUNNY_STORAGE_ZONE and BUNNY_STORAGE_ACCESS_KEY' });
    }
    const firebase = [env.FIREBASE_PROJECT_ID, env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY].filter(Boolean).length;
    if (firebase > 0 && firebase < 3) {
      ctx.addIssue({ code: 'custom', path: ['FIREBASE_PRIVATE_KEY'], message: 'Set all of FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY' });
    }
    if (env.DEMO_OTP_CODE && env.APP_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_OTP_CODE'],
        message: 'DEMO_OTP_CODE must not be set when APP_ENV=production',
      });
    }
    const demoAdmin = Boolean(env.DEMO_ADMIN_EMAIL || env.DEMO_ADMIN_PASSWORD);
    if (demoAdmin && env.APP_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_ADMIN_EMAIL'],
        message: 'Demo admin login must not be set when APP_ENV=production',
      });
    }
    if (demoAdmin && (!env.DEMO_ADMIN_EMAIL || !env.DEMO_ADMIN_PASSWORD)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.DEMO_ADMIN_EMAIL ? 'DEMO_ADMIN_PASSWORD' : 'DEMO_ADMIN_EMAIL'],
        message: 'Set both DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD',
      });
    }
    if (env.DEMO_TEACHER_PASSWORD && env.APP_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_TEACHER_PASSWORD'],
        message: 'DEMO_TEACHER_PASSWORD must not be set when APP_ENV=production',
      });
    }
    const zoomKeys = [env.ZOOM_ACCOUNT_ID, env.ZOOM_CLIENT_ID, env.ZOOM_CLIENT_SECRET];
    if (zoomKeys.some(Boolean) && !zoomKeys.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ZOOM_ACCOUNT_ID'],
        message: 'Set all of ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET',
      });
    }
    if (Boolean(env.BUNNY_STREAM_LIBRARY_ID) !== Boolean(env.BUNNY_STREAM_API_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['BUNNY_STREAM_API_KEY'], message: 'Set both BUNNY_STREAM_LIBRARY_ID and BUNNY_STREAM_API_KEY' });
    }
    if (Boolean(env.BUNNY_STREAM_CDN_HOST) !== Boolean(env.BUNNY_STREAM_TOKEN_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['BUNNY_STREAM_TOKEN_KEY'], message: 'Set both BUNNY_STREAM_CDN_HOST and BUNNY_STREAM_TOKEN_KEY' });
    }
    if ((env.DEMO_OTP_CODE || demoAdmin || env.DEMO_TEACHER_PASSWORD) && !env.DEMO_AUTH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_AUTH_SECRET'],
        message: 'DEMO_AUTH_SECRET is required for demo logins',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
