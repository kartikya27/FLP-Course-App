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
import type { IntegrationKey } from './lib/integration-keys.js';
import type { TokenVerifier } from './lib/token-verifier.js';
import { adminCategoriesRoutes } from './modules/admin/categories.admin.routes.js';
import { adminVideoUploadRoutes } from './modules/admin/videos.admin.routes.js';
import type { BunnyStream } from './modules/bunny/bunny-stream.js';
import { adminCoursesRoutes } from './modules/admin/courses.admin.routes.js';
import { adminDashboardRoutes } from './modules/admin/dashboard.admin.routes.js';
import { adminLiveRoutes } from './modules/admin/live.admin.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { adminStudentsRoutes } from './modules/admin/students.admin.routes.js';
import { authRoutes, type CodeLogin, type DemoLogin } from './modules/auth/auth.routes.js';
import { appConfigRoutes, type AppConfig } from './modules/app-config/app-config.routes.js';
import type { Mailer } from './modules/messaging/messaging.js';
import type { QuizAi } from './modules/quiz/quiz-ai.js';
import { quizRoutes } from './modules/quiz/quiz.routes.js';
import { messagingTestRoutes } from './modules/messaging/messaging-test.routes.js';
import type { DeleteAuthUser, ProvisionAuthUser, SetStaffPassword } from './modules/auth/demo-auth.js';
import { adminDeleteRoutes } from './modules/admin/delete.admin.routes.js';
import { attendanceRoutes } from './modules/attendance/attendance.routes.js';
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
import { integrationRoutes } from './modules/integration/integration.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';
import { batchesAdminRoutes } from './modules/batches/batches.admin.routes.js';
import { branchesAdminRoutes } from './modules/branches/branches.admin.routes.js';
import { batchesStaffRoutes } from './modules/batches/batches.staff.routes.js';
import { batchesStudentRoutes } from './modules/batches/batches.student.routes.js';
import { teachersAdminRoutes } from './modules/teachers/teachers.admin.routes.js';
import { createNotifier, type Notifier } from './modules/notifications/notifier.js';
import { notificationsRoutes } from './modules/notifications/notifications.routes.js';
import { adminNotificationsRoutes } from './modules/notifications/notifications.admin.routes.js';
import type { PushSender } from './modules/notifications/push.js';
import type { FileStorage } from './modules/files/bunny-storage.js';
import { adminLessonFilesRoutes } from './modules/files/lesson-files.admin.routes.js';
import { sessionsRoutes } from './modules/sessions/sessions.routes.js';
import { authPlugin } from './plugins/auth.js';
import { healthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  db: Db;
  verifyToken: TokenVerifier;
  // Demo logins (spec FR-A8); omitted when no demo login is configured.
  demo?: DemoLogin;
  // Login codes the API sends itself (WhatsApp, SMS, email); omitted until AUTH_TOKEN_SECRET and
  // a channel are configured.
  login?: CodeLogin;
  // Transactional email (Zoho CPaaS and/or Gmail): receipts and teacher welcome emails; omitted until configured.
  mailer?: Mailer;
  // The admin panel's address, for links in emails.
  adminPanelUrl?: string;
  // Support contacts and the minimum app version (GET /v1/app/config).
  appConfig?: AppConfig;
  // Claude writes chapter quiz questions and marks answers; omitted without ANTHROPIC_API_KEY.
  quizAi?: QuizAi;
  // Creates auth users for demo logins and admin-added students; omitted when it can't (503).
  provisionAuthUser?: ProvisionAuthUser;
  // Sets a staff password after an emailed reset code; omitted when it can't (no "Forgot password").
  setStaffPassword?: SetStaffPassword;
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
  // Private file storage (lesson PDFs); omitted until the Bunny Storage zone is configured.
  storage?: FileStorage;
  // Push notifications to phones; omitted until Firebase is configured (notifications are then
  // only listed in the app).
  push?: PushSender;
  // Keys of external systems such as the LMS; without any, /v1/integration does not exist.
  integrationKeys?: IntegrationKey[];
  logger?: FastifyServerOptions['logger'];
  corsOrigins?: string[];
  // Proxies in front of the API (request.ip then comes from X-Forwarded-For).
  trustProxy?: boolean | number;
}

declare module 'fastify' {
  interface FastifyInstance {
    // Saves notifications for the app and pushes them to phones.
    notifier: Notifier;
    // Sends email; null until Zoho CPaaS or Gmail is configured.
    mailer: Mailer | null;
    adminPanelUrl: string | null;
  }
}

export async function buildApp(opts: BuildAppOptions) {
  // A number trusts that many proxies, closest first (Fastify's types take it as a function).
  const proxies = opts.trustProxy ?? false;
  const trustProxy = typeof proxies === 'number' ? (_address: string, hop: number) => hop < proxies : proxies;
  const app = Fastify({ logger: opts.logger ?? false, trustProxy }).withTypeProvider<ZodTypeProvider>();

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
  app.decorate('notifier', createNotifier({ db: opts.db, push: opts.push, log: app.log }));
  app.decorate('mailer', opts.mailer ?? null);
  app.decorate('adminPanelUrl', opts.adminPanelUrl ?? null);

  await app.register(healthRoutes);
  await app.register(authRoutes, { db: opts.db, demo: opts.demo, login: opts.login, provisionAuthUser: opts.provisionAuthUser, setStaffPassword: opts.setStaffPassword });
  await app.register(appConfigRoutes, { config: opts.appConfig });
  await app.register(meRoutes, { db: opts.db, deleteAuthUser: opts.deleteAuthUser });
  await app.register(catalogRoutes, { db: opts.db });
  await app.register(learningRoutes, { db: opts.db, playback: opts.playback, storage: opts.storage });
  await app.register(sessionsRoutes, { db: opts.db });
  await app.register(notificationsRoutes, { db: opts.db });
  await app.register(adminNotificationsRoutes, { db: opts.db });
  await app.register(adminLessonFilesRoutes, { db: opts.db, storage: opts.storage });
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
  await app.register(branchesAdminRoutes, { db: opts.db });
  await app.register(batchesStaffRoutes, { db: opts.db, zoomApi: opts.zoomApi });
  await app.register(batchesStudentRoutes, { db: opts.db });
  await app.register(attendanceRoutes, { db: opts.db });
  await app.register(quizRoutes, { db: opts.db, ai: opts.quizAi });
  await app.register(integrationRoutes, { db: opts.db, keys: opts.integrationKeys, provisionAuthUser: opts.provisionAuthUser });
  await app.register(messagingTestRoutes, { otpChannels: opts.login?.otpChannels ?? [], mailer: opts.login?.mailer ?? opts.mailer ?? null });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
