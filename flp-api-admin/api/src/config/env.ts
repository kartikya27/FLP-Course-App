import { z } from 'zod';
import { parseIntegrationKeys } from '../lib/integration-keys.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4000),
  // Comma-separated list of origins allowed to call the API from a browser (the admin panel).
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.url(),
  SUPABASE_URL: z.url(),
  // Server only. Needed by the seed script and to create logins for /v1/integration, not by the request path of the app.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  // External systems allowed to call /v1/integration, as "name:sha256-of-key", comma separated.
  // Two entries with the same name let a key be replaced without downtime. Empty = switched off.
  INTEGRATION_KEY_HASHES: z.string().default('').transform((value, ctx) => {
    try {
      return parseIntegrationKeys(value);
    } catch (err) {
      ctx.addIssue({ code: 'custom', message: (err as Error).message });
      return z.NEVER;
    }
  }),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
