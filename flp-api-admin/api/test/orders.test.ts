import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRazorpay } from '../src/modules/orders/razorpay.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createCourse, createLiveClass, createStudent, enroll, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

const KEY_SECRET = 'test-key-secret';
const WEBHOOK_SECRET = 'test-webhook-secret';
const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('hex');

function fakeRazorpayFetch(orderId = 'order_TEST123') {
  return vi.fn(async () => new Response(JSON.stringify({ id: orderId, status: 'created' }), { status: 200 }));
}

describe('buying', () => {
  let ctx: TestContext;
  let fetchMock: ReturnType<typeof fakeRazorpayFetch>;
  let student: TestUser;

  beforeEach(async () => {
    fetchMock = fakeRazorpayFetch();
    ctx = await createTestContext({
      payments: createRazorpay({
        keyId: 'rzp_test_key',
        keySecret: KEY_SECRET,
        webhookSecret: WEBHOOK_SECRET,
        fetch: fetchMock as unknown as typeof fetch,
      }),
    });
    await resetDb(ctx.db);
    student = await createStudent(ctx, { phone: '+919876543210' });
  });

  afterEach(async () => {
    await ctx.close();
  });

  const createOrder = (payload: object, user = student) =>
    ctx.app.inject({ method: 'POST', url: '/v1/orders', headers: user.headers, payload });
  const verify = (payload: object, user = student) =>
    ctx.app.inject({ method: 'POST', url: '/v1/payments/razorpay/verify', headers: user.headers, payload });
  const webhook = (event: object, signature?: string) => {
    const body = JSON.stringify(event);
    return ctx.app.inject({
      method: 'POST',
      url: '/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': signature ?? sign(body, WEBHOOK_SECRET),
      },
      payload: body,
    });
  };
  const captured = (razorpayOrderId: string, amount: number, paymentId = 'pay_TEST1') => ({
    event: 'payment.captured',
    payload: { payment: { entity: { id: paymentId, order_id: razorpayOrderId, amount, method: 'upi', status: 'captured' } } },
  });
  const count = async (table: string) =>
    (await ctx.db.execute<{ c: string }>(sql.raw(`select count(*)::text as c from ${table}`)))[0]?.c;
  const myCourses = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/v1/my/courses', headers: student.headers })).json();

  it('enrolls straight away in a free course', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 0 });

    const res = await createOrder({ courseId: course.id });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'enrolled' });
    expect((await myCourses()).map((m: { course: { id: string } }) => m.course.id)).toEqual([course.id]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a course the student already has', async () => {
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const res = await createOrder({ courseId: course.id });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'ALREADY_ENROLLED' } });
  });

  it('needs exactly one item', async () => {
    const res = await createOrder({});

    expect(res.statusCode).toBe(400);
  });

  it('creates a Razorpay order for a paid course, priced by the server', async () => {
    const { course } = await createCourse(ctx.db, { title: 'Paid course', pricePaise: 199900 });

    const res = await createOrder({ courseId: course.id, pricePaise: 1 });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      status: 'pending',
      razorpayOrderId: 'order_TEST123',
      amountPaise: 199900,
      currency: 'INR',
      keyId: 'rzp_test_key',
      itemTitle: 'Paid course',
      prefill: { name: 'Asha Verma', contact: '+919876543210', email: null },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect(new Headers(init.headers).get('authorization')).toBe(
      `Basic ${Buffer.from(`rzp_test_key:${KEY_SECRET}`).toString('base64')}`,
    );
    expect(JSON.parse(init.body as string)).toMatchObject({ amount: 199900, currency: 'INR' });
  });

  it('answers 503 for a paid course when payments are not configured', async () => {
    const bare = await createTestContext();
    try {
      const user = await createStudent(bare);
      const { course } = await createCourse(bare.db);

      const res = await bare.app.inject({
        method: 'POST',
        url: '/v1/orders',
        headers: user.headers,
        payload: { courseId: course.id },
      });

      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ error: { code: 'PAYMENTS_NOT_CONFIGURED' } });
    } finally {
      await bare.close();
    }
  });

  it('marks the order failed when Razorpay is down', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const { course } = await createCourse(ctx.db);

    const res = await createOrder({ courseId: course.id });

    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ error: { code: 'UPSTREAM_ERROR' } });
    const rows = await ctx.db.execute<{ status: string }>(sql`select status from orders`);
    expect(rows.map((r) => r.status)).toEqual(['failed']);
  });

  it('unlocks the course after a correctly signed payment, with the course validity', async () => {
    const { course } = await createCourse(ctx.db, { validityDays: 30 });
    await createOrder({ courseId: course.id });

    const res = await verify({
      razorpayOrderId: 'order_TEST123',
      razorpayPaymentId: 'pay_TEST1',
      razorpaySignature: sign('order_TEST123|pay_TEST1', KEY_SECRET),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'paid', courseSlug: course.slug });
    const [mine] = await myCourses();
    expect(mine.course.id).toBe(course.id);
    const days = (new Date(mine.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
  });

  it('rejects a forged signature and unlocks nothing', async () => {
    const { course } = await createCourse(ctx.db);
    await createOrder({ courseId: course.id });

    const res = await verify({
      razorpayOrderId: 'order_TEST123',
      razorpayPaymentId: 'pay_TEST1',
      razorpaySignature: sign('order_TEST123|pay_TEST1', 'wrong-secret'),
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'INVALID_SIGNATURE' } });
    expect(await myCourses()).toEqual([]);
  });

  it("refuses to verify another student's order", async () => {
    const { course } = await createCourse(ctx.db);
    await createOrder({ courseId: course.id });
    const other = await createStudent(ctx, { fullName: 'Other Person' });

    const res = await verify(
      {
        razorpayOrderId: 'order_TEST123',
        razorpayPaymentId: 'pay_TEST1',
        razorpaySignature: sign('order_TEST123|pay_TEST1', KEY_SECRET),
      },
      other,
    );

    expect(res.statusCode).toBe(404);
  });

  it('records one payment and one enrollment when verify is retried', async () => {
    const { course } = await createCourse(ctx.db);
    await createOrder({ courseId: course.id });
    const payload = {
      razorpayOrderId: 'order_TEST123',
      razorpayPaymentId: 'pay_TEST1',
      razorpaySignature: sign('order_TEST123|pay_TEST1', KEY_SECRET),
    };

    await Promise.all([verify(payload), verify(payload)]);
    await verify(payload);

    expect(await count('payments')).toBe('1');
    expect(await count('enrollments')).toBe('1');
  });

  it('unlocks the course from the webhook alone, if the app closed mid-payment', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 199900 });
    await createOrder({ courseId: course.id });

    const res = await webhook(captured('order_TEST123', 199900));

    expect(res.statusCode).toBe(200);
    expect((await myCourses()).map((m: { course: { id: string } }) => m.course.id)).toEqual([course.id]);
  });

  it('records one payment and one enrollment for webhook then verify', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 199900 });
    await createOrder({ courseId: course.id });

    await webhook(captured('order_TEST123', 199900));
    await verify({
      razorpayOrderId: 'order_TEST123',
      razorpayPaymentId: 'pay_TEST1',
      razorpaySignature: sign('order_TEST123|pay_TEST1', KEY_SECRET),
    });

    expect(await count('payments')).toBe('1');
    expect(await count('enrollments')).toBe('1');
  });

  it('rejects a webhook with a bad signature', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 199900 });
    await createOrder({ courseId: course.id });

    const res = await webhook(captured('order_TEST123', 199900), 'forged');

    expect(res.statusCode).toBe(400);
    expect(await myCourses()).toEqual([]);
  });

  it('ignores a captured payment whose amount does not match the order', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 199900 });
    await createOrder({ courseId: course.id });

    const res = await webhook(captured('order_TEST123', 100));

    expect(res.statusCode).toBe(200);
    expect(await myCourses()).toEqual([]);
  });

  it('marks a failed attempt, then accepts a later successful one', async () => {
    const { course } = await createCourse(ctx.db, { pricePaise: 199900 });
    await createOrder({ courseId: course.id });

    await webhook({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_FAIL', order_id: 'order_TEST123', amount: 199900, status: 'failed' } } },
    });
    const afterFail = await ctx.db.execute<{ status: string }>(sql`select status from orders`);
    await webhook(captured('order_TEST123', 199900, 'pay_OK'));

    expect(afterFail.map((r) => r.status)).toEqual(['failed']);
    expect((await myCourses()).length).toBe(1);
  });

  it('sells a standalone live class, but not one that comes with a course', async () => {
    const standalone = await createLiveClass(ctx.db, { pricePaise: 49900 });
    const { course } = await createCourse(ctx.db, { title: 'Host course' });
    const included = await createLiveClass(ctx.db, { courseId: course.id });

    const ok = await createOrder({ liveClassId: standalone.id });
    const refused = await createOrder({ liveClassId: included.id });

    expect(ok.json()).toMatchObject({ status: 'pending', amountPaise: 49900 });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: { code: 'BUY_THE_COURSE' } });
  });

  it('lists purchase history with item titles, newest first', async () => {
    const { course: free } = await createCourse(ctx.db, { title: 'Free one', pricePaise: 0 });
    const { course: paid } = await createCourse(ctx.db, { title: 'Paid one' });
    await createOrder({ courseId: free.id });
    await createOrder({ courseId: paid.id });

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/my/orders', headers: student.headers });

    expect(res.json()).toEqual([
      expect.objectContaining({ itemType: 'course', itemTitle: 'Paid one', status: 'created', amountPaise: 199900 }),
      expect.objectContaining({ itemType: 'course', itemTitle: 'Free one', status: 'paid', amountPaise: 0 }),
    ]);
  });

  it('limits order attempts to 30 a minute per student', async () => {
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    let last = 0;
    for (let i = 0; i < 31; i++) last = (await createOrder({ courseId: course.id })).statusCode;

    expect(last).toBe(429);
  });
});
