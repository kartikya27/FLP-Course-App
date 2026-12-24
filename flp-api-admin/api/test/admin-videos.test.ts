import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { signBunnyUpload } from '../src/modules/bunny/bunny-stream.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createFakeBunny, type FakeBunny } from './helpers/fakes.js';
import { createAdmin, createStudent, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: direct video uploads', () => {
  let ctx: TestContext | undefined;
  let bunny: FakeBunny;
  let admin: TestUser;

  async function start(withBunny = true) {
    bunny = createFakeBunny();
    ctx = await createTestContext(withBunny ? { bunny } : {});
    await resetDb(ctx.db);
    admin = await createAdmin(ctx);
    return ctx;
  }

  beforeEach(() => {
    ctx = undefined;
  });
  afterEach(async () => {
    await ctx?.close();
  });

  const post = (c: TestContext, user: TestUser, payload: object) =>
    c.app.inject({ method: 'POST', url: '/v1/admin/videos/uploads', headers: user.headers, payload });

  it('creates the Bunny video and returns a signed upload', async () => {
    const c = await start();

    const res = await post(c, admin, { title: 'Lesson 1: Welcome' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ videoId: 'bunny-upload-1', libraryId: 'lib-1', signature: 'sig' });
    expect(bunny.uploads).toEqual(['Lesson 1: Welcome']);
  });

  it('says so when Bunny is not set up', async () => {
    const c = await start(false);

    const res = await post(c, admin, { title: 'x' });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('BUNNY_NOT_CONFIGURED');
  });

  it('is admin only', async () => {
    const c = await start();
    const student = await createStudent(c);

    expect((await post(c, student, { title: 'x' })).statusCode).toBe(403);
  });

  it('signs uploads the way Bunny checks them', () => {
    const expected = createHash('sha256').update('lib-1key-11700000000vid-1').digest('hex');
    expect(signBunnyUpload({ libraryId: 'lib-1', apiKey: 'key-1', expiresAt: 1700000000, videoId: 'vid-1' })).toBe(expected);
  });
});
