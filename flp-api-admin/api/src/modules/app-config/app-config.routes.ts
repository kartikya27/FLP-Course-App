import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

// Settings the app reads at start: FLP's support contacts (Help page) and the oldest app version
// that may still be used.
export interface AppConfig {
  support: {
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    website: string | null;
    hours: string | null;
  };
  minAppVersion: string | null;
  updateUrl: string | null;
}

export const EMPTY_APP_CONFIG: AppConfig = {
  support: { email: null, phone: null, whatsapp: null, website: null, hours: null },
  minAppVersion: null,
  updateUrl: null,
};

const appConfigSchema = z.object({
  support: z.object({
    email: z.string().nullable(),
    phone: z.string().nullable(),
    whatsapp: z.string().nullable(),
    website: z.string().nullable(),
    hours: z.string().nullable(),
  }),
  minAppVersion: z.string().nullable(),
  updateUrl: z.string().nullable(),
});

export const appConfigRoutes: FastifyPluginAsyncZod<{ config?: AppConfig }> = async (app, { config }) => {
  // Public: the app reads it before anyone logs in.
  app.get('/v1/app/config', { schema: { response: { 200: appConfigSchema } } }, async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    return config ?? EMPTY_APP_CONFIG;
  });
};
