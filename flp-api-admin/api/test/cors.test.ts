import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';

const ADMIN = 'https://admin.example.com';

describe('CORS for the admin panel', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ corsOrigins: [ADMIN] });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it.each(['PATCH', 'PUT', 'DELETE', 'POST'])('lets the admin panel send %s requests', async (method) => {
    const res = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/v1/admin/courses/00000000-0000-4000-8000-000000000000',
      headers: {
        origin: ADMIN,
        'access-control-request-method': method,
        'access-control-request-headers': 'authorization,content-type',
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ADMIN);
    expect(String(res.headers['access-control-allow-methods'])).toContain(method);
  });

  it('does not answer other websites', async () => {
    const res = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/v1/admin/courses',
      headers: { origin: 'https://evil.example.com', 'access-control-request-method': 'DELETE' },
    });

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
