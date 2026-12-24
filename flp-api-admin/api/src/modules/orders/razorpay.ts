import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../lib/errors.js';

export interface PaymentsProvider {
  keyId: string;
  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{
    id: string;
  }>;
  verifyPaymentSignature(razorpayOrderId: string, razorpayPaymentId: string, signature: string): boolean;
  // Null when no webhook secret is configured.
  verifyWebhookSignature: ((rawBody: string, signature: string) => boolean) | null;
}

const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';

function signatureMatches(secret: string, data: string, signature: string): boolean {
  const expected = Buffer.from(createHmac('sha256', secret).update(data).digest('hex'));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function createRazorpay(opts: {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): PaymentsProvider {
  const doFetch = opts.fetch ?? fetch;
  const auth = `Basic ${Buffer.from(`${opts.keyId}:${opts.keySecret}`).toString('base64')}`;
  const webhookSecret = opts.webhookSecret;

  return {
    keyId: opts.keyId,
    async createOrder({ amountPaise, receipt, notes }) {
      let res: Response;
      try {
        res = await doFetch(RAZORPAY_ORDERS_URL, {
          method: 'POST',
          headers: { authorization: auth, 'content-type': 'application/json' },
          body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
        });
      } catch {
        throw new AppError(502, 'UPSTREAM_ERROR', 'Could not reach the payment provider. Please try again.');
      }
      const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
      if (!res.ok || typeof body?.id !== 'string') {
        throw new AppError(502, 'UPSTREAM_ERROR', 'The payment provider is not responding. Please try again.');
      }
      return { id: body.id };
    },
    verifyPaymentSignature: (orderId, paymentId, signature) =>
      signatureMatches(opts.keySecret, `${orderId}|${paymentId}`, signature),
    verifyWebhookSignature: webhookSecret
      ? (rawBody, signature) => signatureMatches(webhookSecret, rawBody, signature)
      : null,
  };
}
