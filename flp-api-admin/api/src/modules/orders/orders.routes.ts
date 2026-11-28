import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, liveClasses, orders, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { activeCourseEnrollment, hasLiveClassAccess } from '../access/access.repo.js';
import { grantOrderItem, markOrderFailed, markOrderPaid, notifyOrderPaid, emailReceipt } from './orders.service.js';
import type { PaymentsProvider } from './razorpay.js';

interface Item {
  courseId: string | null;
  liveClassId: string | null;
  title: string;
  pricePaise: number;
  courseSlug: string | null;
}

async function resolveItem(db: Db, profile: Profile, body: { courseId?: string; liveClassId?: string }) {
  if (body.courseId) {
    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, body.courseId), eq(courses.status, 'published')));
    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'This course is not available');
    if (await activeCourseEnrollment(db, profile.id, course.id)) {
      throw new AppError(409, 'ALREADY_ENROLLED', 'You already have this course');
    }
    return {
      courseId: course.id,
      liveClassId: null,
      title: course.title,
      pricePaise: course.pricePaise,
      courseSlug: course.slug,
    } satisfies Item;
  }

  const [liveClass] = await db
    .select({ liveClass: liveClasses, courseTitle: courses.title })
    .from(liveClasses)
    .leftJoin(courses, eq(liveClasses.courseId, courses.id))
    .where(eq(liveClasses.id, body.liveClassId!));
  if (!liveClass) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'This live class is not available');
  const c = liveClass.liveClass;
  if (c.courseId) {
    throw new AppError(409, 'BUY_THE_COURSE', `This class comes with the course "${liveClass.courseTitle}"`);
  }
  const over = c.startsAt.getTime() + c.durationMinutes * 60_000 < Date.now();
  if (c.pricePaise === null || c.status === 'cancelled' || c.status === 'ended' || over) {
    throw new AppError(409, 'NOT_FOR_SALE', 'This live class can no longer be booked');
  }
  if (await hasLiveClassAccess(db, profile, c)) {
    throw new AppError(409, 'ALREADY_ENROLLED', 'You already have this live class');
  }
  return { courseId: null, liveClassId: c.id, title: c.title, pricePaise: c.pricePaise, courseSlug: null } satisfies Item;
}

export const ordersRoutes: FastifyPluginAsyncZod<{ db: Db; payments?: PaymentsProvider }> = async (
  app,
  { db, payments },
) => {
  app.post(
    '/v1/orders',
    {
      onRequest: app.authenticate,
      config: {
        rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip },
      },
      schema: {
        body: z
          .object({ courseId: z.uuid().optional(), liveClassId: z.uuid().optional() })
          .refine((b) => Boolean(b.courseId) !== Boolean(b.liveClassId), {
            message: 'Choose one course or one live class',
          }),
        response: {
          201: z.discriminatedUnion('status', [
            z.object({ status: z.literal('enrolled'), orderId: z.uuid() }),
            z.object({
              status: z.literal('pending'),
              orderId: z.uuid(),
              razorpayOrderId: z.string(),
              amountPaise: z.number().int(),
              currency: z.literal('INR'),
              keyId: z.string(),
              itemTitle: z.string(),
              prefill: z.object({
                name: z.string().nullable(),
                contact: z.string().nullable(),
                email: z.string().nullable(),
              }),
            }),
          ]),
        },
      },
    },
    async (request, reply) => {
      const profile = request.profile;
      const item = await resolveItem(db, profile, request.body);

      if (item.pricePaise === 0) {
        const orderId = await db.transaction(async (tx) => {
          const [order] = await tx
            .insert(orders)
            .values({
              userId: profile.id,
              courseId: item.courseId,
              liveClassId: item.liveClassId,
              amountPaise: 0,
              provider: 'free',
              status: 'paid',
              paidAt: new Date(),
            })
            .returning();
          await grantOrderItem(tx as unknown as Db, order!, 'free');
          return order!.id;
        });
        return reply.status(201).send({ status: 'enrolled' as const, orderId });
      }

      if (!payments) throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not set up yet');

      const [order] = await db
        .insert(orders)
        .values({
          userId: profile.id,
          courseId: item.courseId,
          liveClassId: item.liveClassId,
          amountPaise: item.pricePaise,
          provider: 'razorpay',
        })
        .returning();

      let razorpayOrder: { id: string };
      try {
        razorpayOrder = await payments.createOrder({
          amountPaise: item.pricePaise,
          receipt: order!.id,
          notes: { orderId: order!.id, userId: profile.id },
        });
      } catch (err) {
        await markOrderFailed(db, order!.id);
        throw err;
      }
      await db.update(orders).set({ razorpayOrderId: razorpayOrder.id }).where(eq(orders.id, order!.id));

      return reply.status(201).send({
        status: 'pending' as const,
        orderId: order!.id,
        razorpayOrderId: razorpayOrder.id,
        amountPaise: item.pricePaise,
        currency: 'INR' as const,
        keyId: payments.keyId,
        itemTitle: item.title,
        prefill: { name: profile.fullName, contact: profile.phone, email: profile.email },
      });
    },
  );

  app.post(
    '/v1/payments/razorpay/verify',
    {
      onRequest: app.authenticate,
      schema: {
        body: z.object({
          razorpayOrderId: z.string().min(1).max(100),
          razorpayPaymentId: z.string().min(1).max(100),
          razorpaySignature: z.string().min(1).max(200),
        }),
        response: {
          200: z.object({
            status: z.literal('paid'),
            orderId: z.uuid(),
            courseSlug: z.string().nullable(),
            liveClassId: z.uuid().nullable(),
          }),
        },
      },
    },
    async (request) => {
      if (!payments) throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not set up yet');
      const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = request.body;
      if (!payments.verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
        throw new AppError(400, 'INVALID_SIGNATURE', 'The payment could not be verified');
      }
      const [row] = await db
        .select({ order: orders, courseSlug: courses.slug })
        .from(orders)
        .leftJoin(courses, eq(orders.courseId, courses.id))
        .where(and(eq(orders.razorpayOrderId, razorpayOrderId), eq(orders.userId, request.profile.id)));
      if (!row) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

      const paid = await markOrderPaid(db, { order: row.order, razorpayPaymentId, raw: { source: 'verify' } });
      if (paid) {
        await notifyOrderPaid(db, app.notifier, paid);
        // The receipt email doesn't hold up the answer.
        void emailReceipt(db, app.mailer, request.log, paid);
      }
      return {
        status: 'paid' as const,
        orderId: row.order.id,
        courseSlug: row.courseSlug,
        liveClassId: row.order.liveClassId,
      };
    },
  );

  app.get(
    '/v1/my/orders',
    {
      onRequest: app.authenticate,
      schema: {
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              itemType: z.enum(['course', 'live_class']),
              itemTitle: z.string(),
              // Where the purchase opens in the app (null once the item was removed).
              courseSlug: z.string().nullable(),
              liveClassId: z.uuid().nullable(),
              amountPaise: z.number().int(),
              currency: z.string(),
              status: z.enum(['created', 'paid', 'failed', 'refunded']),
              createdAt: z.date(),
              paidAt: z.date().nullable(),
            }),
          ),
        },
      },
    },
    async (request) => {
      const rows = await db
        .select({
          order: orders,
          courseTitle: courses.title,
          courseSlug: courses.slug,
          liveClassTitle: liveClasses.title,
        })
        .from(orders)
        .leftJoin(courses, eq(orders.courseId, courses.id))
        .leftJoin(liveClasses, eq(orders.liveClassId, liveClasses.id))
        .where(eq(orders.userId, request.profile.id))
        .orderBy(desc(orders.createdAt), desc(sql`${orders.id}`));
      return rows.map((r) => ({
        id: r.order.id,
        itemType: r.order.courseId ? ('course' as const) : ('live_class' as const),
        itemTitle: r.courseTitle ?? r.liveClassTitle ?? 'Removed item',
        courseSlug: r.courseSlug ?? null,
        liveClassId: r.liveClassTitle ? r.order.liveClassId : null,
        amountPaise: r.order.amountPaise,
        currency: r.order.currency,
        status: r.order.status,
        createdAt: r.order.createdAt,
        paidAt: r.order.paidAt,
      }));
    },
  );
};

