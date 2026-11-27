import RazorpayCheckout from 'react-native-razorpay';
import { colors } from '../ui/theme';

export class PaymentCancelledError extends Error {
  constructor() {
    super('Payment cancelled');
    this.name = 'PaymentCancelledError';
  }
}

export class PaymentFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentFailedError';
  }
}

// Razorpay's native SDKs report a cancelled checkout with code 2.
const PAYMENT_CANCELLED = 2;

export interface CheckoutRequest {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  itemTitle: string;
  prefill: { name: string | null; contact: string | null; email: string | null };
}

export interface CheckoutSuccess {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export async function openRazorpayCheckout(request: CheckoutRequest): Promise<CheckoutSuccess> {
  try {
    const result = await RazorpayCheckout.open({
      key: request.keyId,
      order_id: request.razorpayOrderId,
      amount: request.amountPaise,
      currency: 'INR',
      name: 'FLP Worldwide',
      description: request.itemTitle,
      prefill: {
        name: request.prefill.name ?? undefined,
        contact: request.prefill.contact ?? undefined,
        email: request.prefill.email ?? undefined,
      },
      theme: { color: colors.primary },
    });
    return {
      razorpayOrderId: result.razorpay_order_id,
      razorpayPaymentId: result.razorpay_payment_id,
      razorpaySignature: result.razorpay_signature,
    };
  } catch (err) {
    const { code, description } = (err ?? {}) as { code?: number; description?: string };
    if (code === PAYMENT_CANCELLED || /cancel/i.test(description ?? '')) throw new PaymentCancelledError();
    throw new PaymentFailedError('The payment did not go through. No money was taken, or it will be refunded.');
  }
}
