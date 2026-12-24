import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Db } from './db/client.js';
import { errorHandler, notFoundHandler } from './lib/errors.js';
import type { IntegrationKey } from './lib/integration-keys.js';
import type { TokenVerifier } from './lib/token-verifier.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { myCoursesRoutes } from './modules/courses/my-courses.routes.js';
import { integrationRoutes } from './modules/integration/integration.routes.js';
import type { CreatePhoneUser } from './modules/integration/people.service.js';
import { meRoutes } from './modules/me/me.routes.js';
import { authPlugin } from './plugins/auth.js';
import { healthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  db: Db;
  verifyToken: TokenVerifier;
  logger?: FastifyServerOptions['logger'];
  corsOrigins?: string[];
  integrationKeys?: IntegrationKey[];
  // Creates a confirmed phone login in Supabase. Without it, only people who already have a login can be linked.
  createPhoneUser?: CreatePhoneUser;
}

export async function buildApp(opts: BuildAppOptions) {
  const app = Fastify({ logger: opts.logger ?? false }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  await app.register(helmet);
  await app.register(cors, {
    origin: opts.corsOrigins ?? false,
    // The default leaves out PATCH, PUT and DELETE.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(authPlugin, { db: opts.db, verifyToken: opts.verifyToken });

  await app.register(healthRoutes);
  await app.register(meRoutes, { db: opts.db });
  await app.register(adminRoutes);
  await app.register(myCoursesRoutes, { db: opts.db });
  await app.register(integrationRoutes, {
    db: opts.db,
    keys: opts.integrationKeys ?? [],
    createPhoneUser: opts.createPhoneUser,
  });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
