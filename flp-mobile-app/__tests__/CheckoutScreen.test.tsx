import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import RazorpayCheckout from 'react-native-razorpay';
import type { CheckoutItem } from '../src/navigation/types';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { CheckoutScreen } from '../src/screens/checkout/CheckoutScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const razorpayOpen = RazorpayCheckout.open as jest.Mock;

const paid: CheckoutItem = {
  kind: 'course',
  courseId: 'course-1',
  slug: 'start-your-home-business',
  title: 'Start Your Home Business',
  pricePaise: 199900,
};

const pending = {
  status: 'pending',
  orderId: 'o1',
  razorpayOrderId: 'order_ABC',
  amountPaise: 199900,
  currency: 'INR',
  keyId: 'rzp_test_key',
  itemTitle: 'Start Your Home Business',
  prefill: { name: 'Asha Verma', contact: '+919876543210', email: null },
};

describe('CheckoutScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
    razorpayOpen.mockReset();
    useSession.setState({ profile: makeProfile() });
  });

  async function show(item: CheckoutItem = paid) {
    await renderWithQuery(<CheckoutScreen {...screenProps(item, navigation)} />);
  }

  it('shows the order summary with the total', async () => {
    await show();

    expect(screen.getByText('Start Your Home Business')).toBeOnTheScreen();
    expect(screen.getAllByText('₹1,999').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Pay ₹1,999' })).toBeOnTheScreen();
  });

  it('enrolls in a free course without Razorpay', async () => {
    routeApi(api, { 'POST /v1/orders': { status: 'enrolled', orderId: 'o1' } });
    await show({ ...paid, pricePaise: 0 });

    await fireEvent.press(screen.getByRole('button', { name: 'Enroll for free' }));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('PaymentSuccess', { ...paid, pricePaise: 0 }));
    expect(razorpayOpen).not.toHaveBeenCalled();
  });

  it('pays through Razorpay, verifies, and shows success', async () => {
    const verifyBodies: string[] = [];
    routeApi(api, {
      'POST /v1/orders': pending,
      'POST /v1/payments/razorpay/verify': (init?: RequestInit) => {
        verifyBodies.push(init!.body as string);
        return { status: 'paid', orderId: 'o1', courseSlug: paid.slug, liveClassId: null };
      },
    });
    razorpayOpen.mockResolvedValue({
      razorpay_order_id: 'order_ABC',
      razorpay_payment_id: 'pay_XYZ',
      razorpay_signature: 'sig',
    });
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Pay ₹1,999' }));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('PaymentSuccess', paid));
    expect(razorpayOpen).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'rzp_test_key', order_id: 'order_ABC', amount: 199900, currency: 'INR' }),
    );
    expect(JSON.parse(verifyBodies[0]!)).toEqual({
      razorpayOrderId: 'order_ABC',
      razorpayPaymentId: 'pay_XYZ',
      razorpaySignature: 'sig',
    });
  });

  it('says so when the student cancels the payment', async () => {
    routeApi(api, { 'POST /v1/orders': pending });
    razorpayOpen.mockRejectedValue({ code: 2, description: 'Payment Cancelled' });
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Pay ₹1,999' }));

    expect(await screen.findByText('Payment cancelled. You have not been charged.')).toBeOnTheScreen();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('shows the API message when payments are not set up', async () => {
    routeApi(api, {
      'POST /v1/orders': new ApiError(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not set up yet'),
    });
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Pay ₹1,999' }));

    expect(await screen.findByText('Payments are not set up yet')).toBeOnTheScreen();
  });

  it('sends a student who already owns the course to it', async () => {
    routeApi(api, { 'POST /v1/orders': new ApiError(409, 'ALREADY_ENROLLED', 'You already have this course') });
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Pay ₹1,999' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Go to course' }));

    expect(navigation.replace).toHaveBeenCalledWith('CoursePlayer', { slug: paid.slug });
  });
});
