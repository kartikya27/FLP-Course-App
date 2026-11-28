import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import { orders } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { markOrderFailed, markOrderPaid, notifyOrderPaid, emailReceipt } from './orders.service.js';
import type { PaymentsProvider } from './razorpay.js';

interface PaymentEntity {
  id?: unknown;
  order_id?: unknown;
  amount?: unknown;
  method?: unknown;
}

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
  }
}

// Razorpay webhooks: the source of truth for payments (spec FR-P4). Signed over the raw body,
// so this plugin keeps the body as text for its own routes only.
export const razorpayWebhookRoutes: FastifyPluginAsync<{ db: Db; payments?: PaymentsProvider }> = async (
  app,
  { db, payments },
) => {
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    request.rawBody = body as string;
    try {
      done(null, JSON.parse(body as string));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.post('/v1/webhooks/razorpay', async (request) => {
    const verifySignature = payments?.verifyWebhookSignature;
    if (!verifySignature) throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'Webhooks are not set up');
    const signature = request.headers['x-razorpay-signature'];
    if (typeof signature !== 'string' || !request.rawBody || !verifySignature(request.rawBody, signature)) {
      throw new AppError(400, 'INVALID_SIGNATURE', 'Invalid webhook signature');
    }

    const event = request.body as { event?: string; payload?: { payment?: { entity?: PaymentEntity } } };
    const payment = event.payload?.payment?.entity;
    if (typeof payment?.order_id !== 'string' || typeof payment.id !== 'string') return { ok: true };

    const [order] = await db.select().from(orders).where(eq(orders.razorpayOrderId, payment.order_id));
    if (!order) return { ok: true };

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      if (payment.amount !== order.amountPaise) {
        request.log.warn({ orderId: order.id }, 'Ignoring a captured payment whose amount does not match');
        return { ok: true };
      }
      const paid = await markOrderPaid(db, {
        order,
        razorpayPaymentId: payment.id,
        method: typeof payment.method === 'string' ? payment.method : null,
        raw: event,
      });
      if (paid) {
        await notifyOrderPaid(db, app.notifier, paid);
        // The receipt email doesn't hold up the answer.
        void emailReceipt(db, app.mailer, request.log, paid);
      }
    } else if (event.event === 'payment.failed') {
      await markOrderFailed(db, order.id);
    }
    return { ok: true };
  });
};
