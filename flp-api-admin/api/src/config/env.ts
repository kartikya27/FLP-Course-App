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
    // How many proxies sit in front of the API (Hostinger has one), so request.ip is the real
    // visitor and per-address login limits don't lump everyone together. true/false or a number;
    // blank = 1 when NODE_ENV=production, else 0.
    TRUST_PROXY: optional(z.string().regex(/^(true|false|\d+)$/, 'TRUST_PROXY is true, false or a number of proxies')),
    // At most this many student login codes are sent per hour in total (guards the WhatsApp/SMS
    // bill against bots cycling through numbers).
    OTP_MAX_SENDS_PER_HOUR: z.coerce.number().int().positive().default(300),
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
    // Google Play / App Store review login: this one number logs in with this code and no WhatsApp
    // or SMS is sent. Allowed on production; every other number still needs a real code.
    REVIEW_PHONE: optional(z.string().regex(/^(\+?91)?[6-9]\d{9}$/, 'REVIEW_PHONE is a 10-digit Indian mobile number')),
    REVIEW_OTP_CODE: optional(z.string().regex(/^\d{6}$/, 'REVIEW_OTP_CODE must be 6 digits')),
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
    // The Referer the app sends with video requests. FLP's Stream library refuses requests without
    // an allowed Referer (phones send none), and Bunny's own player domain is always allowed.
    // "off" sends none (only if the library accepts requests without a Referer).
    BUNNY_STREAM_REFERER: z.preprocess(
      blankToUndefined,
      z.union([z.literal('off'), z.url()]).default('https://iframe.mediadelivery.net/'),
    ),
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
    // Signs the API's own login tokens (codes sent by WhatsApp, SMS or email). At least 32 random
    // characters; changing it signs everyone out.
    AUTH_TOKEN_SECRET: optional(z.string().min(32, 'AUTH_TOKEN_SECRET must be at least 32 characters')),
    // Student login codes: which channels to use and in what order (a failed send tries the next).
    OTP_CHANNELS: z
      .string()
      .default('whatsapp,sms')
      .transform((value) => value.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean))
      .pipe(z.array(z.enum(['whatsapp', 'sms'], 'OTP_CHANNELS takes whatsapp and/or sms, e.g. whatsapp,sms'))),
    // Meta WhatsApp Cloud API, direct: a System User token, the business number's Phone number ID,
    // and an approved authentication template with a copy-code button.
    WHATSAPP_ACCESS_TOKEN: optional(z.string()),
    WHATSAPP_PHONE_NUMBER_ID: optional(z.string()),
    WHATSAPP_OTP_TEMPLATE: optional(z.string()),
    WHATSAPP_OTP_LANGUAGE: z.preprocess(blankToUndefined, z.string().default('en')),
    // "false" when the template has no copy-code / one-tap button.
    WHATSAPP_OTP_BUTTON: z.preprocess(blankToUndefined, z.enum(['true', 'false']).default('true')),
    WHATSAPP_GRAPH_VERSION: optional(z.string().regex(/^v\d+\.\d+$/, 'WHATSAPP_GRAPH_VERSION looks like v23.0')),
    // Zoho CPaaS (cpaas.zoho.com): one API key per channel of the sending Agent.
    ZOHO_CPAAS_BASE_URL: optional(z.url()),
    // SMS: the sender's key and the DLT-approved OTP template (its key or alias); the variable is the
    // template's merge tag for the code, e.g. {{otp}} → otp.
    ZOHO_SMS_API_KEY: optional(z.string()),
    ZOHO_SMS_SENDER_KEY: optional(z.string()),
    ZOHO_SMS_OTP_TEMPLATE: optional(z.string()),
    ZOHO_SMS_OTP_VARIABLE: z.preprocess(blankToUndefined, z.string().default('otp')),
    // WhatsApp through Zoho (used only when the Meta keys above are not set).
    ZOHO_WHATSAPP_API_KEY: optional(z.string()),
    ZOHO_WHATSAPP_FROM: optional(z.string()),
    ZOHO_WHATSAPP_OTP_TEMPLATE: optional(z.string()),
    ZOHO_WHATSAPP_OTP_VARIABLE: z.preprocess(blankToUndefined, z.string().default('code')),
    // Email: staff login codes, receipts and teacher welcome emails. The from address must be on a
    // domain verified in Zoho CPaaS.
    ZOHO_EMAIL_API_KEY: optional(z.string()),
    MAIL_FROM_ADDRESS: optional(z.email()),
    // Email through a Gmail or Google Workspace mailbox, with a Google App password (not the normal
    // one). Port 587 is for hosts that block 465.
    GMAIL_SMTP_USER: optional(z.email()),
    GMAIL_SMTP_APP_PASSWORD: optional(z.string()),
    GMAIL_SMTP_PORT: z.preprocess(blankToUndefined, z.enum(['465', '587'], 'GMAIL_SMTP_PORT is 465 or 587').default('465')),
    // Which email provider is tried first; when it fails, the next one sends. One left out is off.
    MAIL_PROVIDERS: z.preprocess(
      blankToUndefined,
      z
        .string()
        .default('zoho,gmail')
        .transform((value) => value.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean))
        .pipe(z.array(z.enum(['zoho', 'gmail'], 'MAIL_PROVIDERS takes zoho and/or gmail, e.g. zoho,gmail'))),
    ),
    MAIL_FROM_NAME: z.preprocess(blankToUndefined, z.string().default('FLP Worldwide')),
    // The admin panel's address, for links in emails (defaults to the first CORS origin).
    ADMIN_PANEL_URL: optional(z.url()),
    // Shown on the app's Help page (GET /v1/app/config). Phone numbers in E.164, e.g. +919876543210.
    SUPPORT_EMAIL: optional(z.email()),
    SUPPORT_PHONE: optional(z.string()),
    SUPPORT_WHATSAPP: optional(z.string()),
    SUPPORT_WEBSITE: optional(z.url()),
    SUPPORT_HOURS: optional(z.string()),
    // App versions older than this are asked to update (e.g. 1.1); where the update is.
    MIN_APP_VERSION: optional(z.string().regex(/^\d+(\.\d+){0,2}$/, 'MIN_APP_VERSION looks like 1.2 or 1.2.3')),
    APP_UPDATE_URL: optional(z.url()),
    // Claude (Anthropic API) writes chapter quiz questions and marks students' answers. Without a
    // key, staff write questions and mark answers themselves.
    ANTHROPIC_API_KEY: optional(z.string()),
    QUIZ_AI_MODEL: optional(z.string()),
    // External systems such as the LMS that may use /v1/integration (docs/integration-api.md):
    // name:hash, comma-separated, made with `npm run integration:key -w api`. Blank = off.
    INTEGRATION_KEY_HASHES: optional(
      z.string().regex(/^\s*[\w-]+:[0-9a-fA-F]{64}(\s*,\s*[\w-]+:[0-9a-fA-F]{64})*\s*$/, 'INTEGRATION_KEY_HASHES looks like lms:<64 hex characters>'),
    ),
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
    const allOrNone = (names: (keyof typeof env)[], label: string) => {
      const set = names.filter((name) => Boolean(env[name]));
      if (set.length > 0 && set.length < names.length) {
        const missing = names.find((name) => !env[name])!;
        ctx.addIssue({ code: 'custom', path: [missing], message: `${label}: set all of ${names.join(', ')}` });
      }
    };
    allOrNone(['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_OTP_TEMPLATE'], 'WhatsApp Cloud API');
    allOrNone(['ZOHO_SMS_API_KEY', 'ZOHO_SMS_SENDER_KEY', 'ZOHO_SMS_OTP_TEMPLATE'], 'Zoho SMS');
    allOrNone(['ZOHO_WHATSAPP_API_KEY', 'ZOHO_WHATSAPP_FROM', 'ZOHO_WHATSAPP_OTP_TEMPLATE'], 'Zoho WhatsApp');
    allOrNone(['ZOHO_EMAIL_API_KEY', 'MAIL_FROM_ADDRESS'], 'Zoho email');
    allOrNone(['GMAIL_SMTP_USER', 'GMAIL_SMTP_APP_PASSWORD'], 'Gmail');
    allOrNone(['REVIEW_PHONE', 'REVIEW_OTP_CODE'], 'Review login');
    if (env.REVIEW_PHONE && !env.AUTH_TOKEN_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['AUTH_TOKEN_SECRET'], message: 'AUTH_TOKEN_SECRET is required for the review login' });
    }
    const codeLogin = Boolean(
      env.WHATSAPP_ACCESS_TOKEN || env.ZOHO_SMS_API_KEY || env.ZOHO_WHATSAPP_API_KEY || env.ZOHO_EMAIL_API_KEY || env.GMAIL_SMTP_USER,
    );
    if (codeLogin && !env.AUTH_TOKEN_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_TOKEN_SECRET'],
        message: 'AUTH_TOKEN_SECRET is required for WhatsApp, SMS and email login codes (openssl rand -hex 32)',
      });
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
