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
    RAZORPAY_KEY_ID: optional(z.string()),
    RAZORPAY_KEY_SECRET: optional(z.string()),
    RAZORPAY_WEBHOOK_SECRET: optional(z.string()),
    ZOOM_SDK_KEY: optional(z.string()),
    ZOOM_SDK_SECRET: optional(z.string()),
    // Played for every video lesson outside production until Bunny Stream is configured.
    SAMPLE_VIDEO_URL: z.url().default('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'),
  })
  .superRefine((env, ctx) => {
    if (env.DEMO_OTP_CODE && env.APP_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_OTP_CODE'],
        message: 'DEMO_OTP_CODE must not be set when APP_ENV=production',
      });
    }
    if (env.DEMO_OTP_CODE && !env.DEMO_AUTH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_AUTH_SECRET'],
        message: 'DEMO_AUTH_SECRET is required when DEMO_OTP_CODE is set',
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
