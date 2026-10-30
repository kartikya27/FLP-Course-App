import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Db } from './db/client.js';
import { errorHandler, notFoundHandler } from './lib/errors.js';
import type { TokenVerifier } from './lib/token-verifier.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { authRoutes, type DemoLogin } from './modules/auth/auth.routes.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';
import { doubtsRoutes } from './modules/doubts/doubts.routes.js';
import { learningRoutes } from './modules/learning/learning.routes.js';
import type { PlaybackProvider } from './modules/learning/playback.js';
import { liveRoutes } from './modules/live/live.routes.js';
import type { ZoomSigner } from './modules/live/zoom.js';
import { ordersRoutes } from './modules/orders/orders.routes.js';
import type { PaymentsProvider } from './modules/orders/razorpay.js';
import { razorpayWebhookRoutes } from './modules/orders/webhook.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { authPlugin } from './plugins/auth.js';
import { healthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  db: Db;
  verifyToken: TokenVerifier;
  // Demo OTP login (spec FR-A8); omitted when DEMO_OTP_CODE is not set.
  demo?: DemoLogin;
  // Signs video playback URLs; omitted in production until Bunny Stream is configured.
  playback?: PlaybackProvider;
  // Razorpay; omitted until keys are configured (paid orders then answer 503).
  payments?: PaymentsProvider;
  // Zoom Meeting SDK signer; omitted until Zoom keys are configured (join then answers 503).
  zoom?: ZoomSigner;
  logger?: FastifyServerOptions['logger'];
  corsOrigins?: string[];
}

export async function buildApp(opts: BuildAppOptions) {
  const app = Fastify({ logger: opts.logger ?? false }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  await app.register(helmet);
  await app.register(cors, { origin: opts.corsOrigins ?? false });
  // Only routes that opt in through config.rateLimit are limited. Runs after authentication.
  await app.register(rateLimit, {
    global: false,
    hook: 'preHandler',
    errorResponseBuilder: (_request, context) => ({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: `Too many attempts. Try again in ${context.after}.`,
    }),
  });
  await app.register(authPlugin, { db: opts.db, verifyToken: opts.verifyToken });

  await app.register(healthRoutes);
  await app.register(authRoutes, { db: opts.db, demo: opts.demo });
  await app.register(meRoutes, { db: opts.db });
  await app.register(catalogRoutes, { db: opts.db });
  await app.register(learningRoutes, { db: opts.db, playback: opts.playback });
  await app.register(ordersRoutes, { db: opts.db, payments: opts.payments });
  await app.register(razorpayWebhookRoutes, { db: opts.db, payments: opts.payments });
  await app.register(liveRoutes, { db: opts.db, zoom: opts.zoom });
  await app.register(doubtsRoutes, { db: opts.db });
  await app.register(adminRoutes);

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
