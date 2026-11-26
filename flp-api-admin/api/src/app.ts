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
import { adminCategoriesRoutes } from './modules/admin/categories.admin.routes.js';
import { adminVideoUploadRoutes } from './modules/admin/videos.admin.routes.js';
import type { BunnyStream } from './modules/bunny/bunny-stream.js';
import { adminCoursesRoutes } from './modules/admin/courses.admin.routes.js';
import { adminDashboardRoutes } from './modules/admin/dashboard.admin.routes.js';
import { adminLiveRoutes } from './modules/admin/live.admin.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { adminStudentsRoutes } from './modules/admin/students.admin.routes.js';
import { authRoutes, type DemoLogin } from './modules/auth/auth.routes.js';
import type { DeleteAuthUser, ProvisionAuthUser } from './modules/auth/demo-auth.js';
import { adminDeleteRoutes } from './modules/admin/delete.admin.routes.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';
import { doubtsRoutes } from './modules/doubts/doubts.routes.js';
import { learningRoutes } from './modules/learning/learning.routes.js';
import type { PlaybackProvider } from './modules/learning/playback.js';
import { liveRoutes } from './modules/live/live.routes.js';
import type { ZoomSigner } from './modules/live/zoom.js';
import { staffLiveRoutes } from './modules/live/live.staff.routes.js';
import type { ZoomApi } from './modules/zoom/zoom-api.js';
import { zoomWebhookRoutes } from './modules/zoom/zoom-webhook.routes.js';
import { recordingsRoutes } from './modules/live/recordings.routes.js';
import { ordersRoutes } from './modules/orders/orders.routes.js';
import type { PaymentsProvider } from './modules/orders/razorpay.js';
import { razorpayWebhookRoutes } from './modules/orders/webhook.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';
import { batchesAdminRoutes } from './modules/batches/batches.admin.routes.js';
import { batchesStaffRoutes } from './modules/batches/batches.staff.routes.js';
import { batchesStudentRoutes } from './modules/batches/batches.student.routes.js';
import { teachersAdminRoutes } from './modules/teachers/teachers.admin.routes.js';
import { authPlugin } from './plugins/auth.js';
import { healthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  db: Db;
  verifyToken: TokenVerifier;
  // Demo logins (spec FR-A8); omitted when no demo login is configured.
  demo?: DemoLogin;
  // Creates auth users for demo logins and admin-added students; omitted when it can't (503).
  provisionAuthUser?: ProvisionAuthUser;
  // Removes logins when an admin deletes a student or teacher; omitted when it can't (503).
  deleteAuthUser?: DeleteAuthUser;
  // Bunny Stream: direct lesson uploads from the admin panel; omitted until its keys are configured.
  bunny?: BunnyStream;
  // Signs video playback URLs; omitted in production until Bunny Stream is configured.
  playback?: PlaybackProvider;
  // Razorpay; omitted until keys are configured (paid orders then answer 503).
  payments?: PaymentsProvider;
  // Zoom Meeting SDK signer for the in-app view; omitted until the SDK keys are configured.
  zoom?: ZoomSigner;
  // Zoom Server-to-Server app that creates and runs meetings; omitted until its keys are configured.
  zoomApi?: ZoomApi;
  // Secret token of the Zoom app's webhook (recordings); omitted until configured (webhook then answers 503).
  zoomWebhookSecret?: string;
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
  // @fastify/cors only allows GET, HEAD and POST unless told otherwise; the admin panel also edits
  // (PATCH, PUT) and deletes.
  await app.register(cors, {
    origin: opts.corsOrigins ?? false,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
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
  await app.register(authRoutes, { db: opts.db, demo: opts.demo, provisionAuthUser: opts.provisionAuthUser });
  await app.register(meRoutes, { db: opts.db });
  await app.register(catalogRoutes, { db: opts.db });
  await app.register(learningRoutes, { db: opts.db, playback: opts.playback });
  await app.register(ordersRoutes, { db: opts.db, payments: opts.payments });
  await app.register(razorpayWebhookRoutes, { db: opts.db, payments: opts.payments });
  await app.register(liveRoutes, { db: opts.db, zoom: opts.zoom });
  await app.register(doubtsRoutes, { db: opts.db });
  await app.register(adminDashboardRoutes, { db: opts.db });
  await app.register(adminCoursesRoutes, { db: opts.db });
  await app.register(adminCategoriesRoutes, { db: opts.db });
  await app.register(adminVideoUploadRoutes, { bunny: opts.bunny });
  await app.register(adminLiveRoutes, { db: opts.db, zoomApi: opts.zoomApi });
  await app.register(staffLiveRoutes, { db: opts.db, zoomApi: opts.zoomApi });
  await app.register(adminStudentsRoutes, { db: opts.db, provisionAuthUser: opts.provisionAuthUser });
  await app.register(adminRoutes);
  await app.register(adminDeleteRoutes, { db: opts.db, zoomApi: opts.zoomApi, deleteAuthUser: opts.deleteAuthUser });
  await app.register(teachersAdminRoutes, { db: opts.db, provisionAuthUser: opts.provisionAuthUser });
  await app.register(staffRoutes, { zoomApi: opts.zoomApi });
  await app.register(recordingsRoutes, { db: opts.db, playback: opts.playback });
  await app.register(zoomWebhookRoutes, { db: opts.db, secret: opts.zoomWebhookSecret });
  await app.register(batchesAdminRoutes, { db: opts.db });
  await app.register(batchesStaffRoutes, { db: opts.db, zoomApi: opts.zoomApi });
  await app.register(batchesStudentRoutes, { db: opts.db });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
