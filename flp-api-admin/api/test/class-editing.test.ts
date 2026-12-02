import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { liveClasses, notifications } from '../src/db/schema/index.js';
import { normalizeIndianPhone } from '../src/lib/phone.js';
import type { OtpChannel } from '../src/modules/messaging/messaging.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createFakeZoom, type FakeZoom } from './helpers/fakes.js';
import {
  addMember,
  createAdmin,
  createBatch,
  createCourse,
  createLiveClass,
  createStudent,
  createTeacher,
  enroll,
  minutesFromNow,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('editing and cancelling batch classes', () => {
  let ctx: TestContext;
  let zoom: FakeZoom;
  let admin: TestUser;
  let teacher: TestTeacher;
  let student: TestUser;

  beforeAll(async () => {
    zoom = createFakeZoom();
    ctx = await createTestContext({ zoomApi: zoom });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    zoom.reset();
    admin = await createAdmin(ctx);
    teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
    student = await createStudent(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (user: TestUser, method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });

  async function batchClass(overrides: Parameters<typeof createLiveClass>[1] = {}) {
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
    await addMember(ctx.db, batch.id, student.id);
    const c = await createLiveClass(ctx.db, {
      batchId: batch.id,
      teacherId: teacher.teacherId,
      startsAt: minutesFromNow(60),
      zoomMeetingId: '900000001',
      zoomJoinUrl: 'https://zoom.us/j/900000001',
      ...overrides,
    });
    return { batch, c };
  }

  const notificationsFor = (userId: string) => ctx.db.select().from(notifications).where(eq(notifications.userId, userId));

  it('lets the batch teacher rename and move a class: Zoom follows, students are told, the reminder is re-armed', async () => {
    const { c } = await batchClass();
    await ctx.db.update(liveClasses).set({ reminderSentAt: new Date() }).where(eq(liveClasses.id, c.id));
    const later = minutesFromNow(24 * 60);

    const res = await call(teacher, 'PATCH', `/v1/staff/live-classes/${c.id}`, {
      title: 'Pricing your product (part 2)',
      startsAt: later.toISOString(),
      durationMinutes: 90,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: 'Pricing your product (part 2)', durationMinutes: 90 });
    expect(new Date(res.json().startsAt).getTime()).toBe(later.getTime());
    expect(zoom.updated).toEqual([
      { meetingId: '900000001', changes: { topic: 'Pricing your product (part 2)', startsAt: later, durationMinutes: 90 } },
    ]);
    const [stored] = await ctx.db.select().from(liveClasses).where(eq(liveClasses.id, c.id));
    expect(stored!.reminderSentAt).toBeNull();
    expect(await notificationsFor(student.id)).toEqual([expect.objectContaining({ kind: 'class_rescheduled', title: 'Class time changed' })]);
  });

  it('renames without telling students when the time stays the same', async () => {
    const { c } = await batchClass();

    const res = await call(teacher, 'PATCH', `/v1/staff/live-classes/${c.id}`, { title: 'A better title' });

    expect(res.statusCode).toBe(200);
    expect(await notificationsFor(student.id)).toEqual([]);
  });

  it("keeps other teachers and students out of a class's edits", async () => {
    const { c } = await batchClass();
    const other = await createTeacher(ctx, { fullName: 'Other Teacher' });

    expect((await call(other, 'PATCH', `/v1/staff/live-classes/${c.id}`, { title: 'Not mine' })).statusCode).toBe(403);
    expect((await call(student, 'PATCH', `/v1/staff/live-classes/${c.id}`, { title: 'Not mine' })).statusCode).toBe(403);
    expect((await call(other, 'POST', `/v1/staff/live-classes/${c.id}/cancel`)).statusCode).toBe(403);
    expect((await call(admin, 'PATCH', `/v1/staff/live-classes/${c.id}`, { title: 'Admin may' })).statusCode).toBe(200);
  });

  it('refuses a new time in the past, and time changes once a class has started or ended', async () => {
    const { c } = await batchClass();
    const past = await call(teacher, 'PATCH', `/v1/staff/live-classes/${c.id}`, { startsAt: minutesFromNow(-30).toISOString() });
    expect(past.statusCode).toBe(400);

    await ctx.db.update(liveClasses).set({ status: 'ended' }).where(eq(liveClasses.id, c.id));
    const moved = await call(teacher, 'PATCH', `/v1/staff/live-classes/${c.id}`, { startsAt: minutesFromNow(120).toISOString() });
    expect(moved.statusCode).toBe(409);
    expect(moved.json().error.code).toBe('CLASS_NOT_EDITABLE');
    // A typo in an old class's title can still be fixed.
    expect((await call(teacher, 'PATCH', `/v1/staff/live-classes/${c.id}`, { title: 'Fixed title' })).statusCode).toBe(200);
  });

  it('lets the batch teacher cancel a class: the Zoom meeting goes and students are told', async () => {
    const { c } = await batchClass();

    const res = await call(teacher, 'POST', `/v1/staff/live-classes/${c.id}/cancel`);

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('cancelled');
    expect(zoom.deleted).toEqual(['900000001']);
    expect(await notificationsFor(student.id)).toEqual([expect.objectContaining({ kind: 'class_cancelled' })]);
  });

  it('tells students when the admin moves a class too', async () => {
    const { c } = await batchClass();
    const later = minutesFromNow(48 * 60);

    const res = await call(admin, 'PATCH', `/v1/admin/live-classes/${c.id}`, { startsAt: later.toISOString() });

    expect(res.statusCode).toBe(200);
    expect(await notificationsFor(student.id)).toEqual([expect.objectContaining({ kind: 'class_rescheduled' })]);
  });
});

describe('who is on a course, and which batches a student is in', () => {
  let ctx: TestContext;
  let admin: TestUser;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("lists a course's students with active access; removing one takes them off the list", async () => {
    const { course } = await createCourse(ctx.db);
    const asha = await createStudent(ctx, { fullName: 'Asha Verma', phone: '+919876543210' });
    const ravi = await createStudent(ctx, { fullName: 'Ravi Kumar' });
    const gone = await createStudent(ctx, { fullName: 'Old Student' });
    const access = await enroll(ctx.db, { userId: asha.id, courseId: course.id });
    await enroll(ctx.db, { userId: ravi.id, courseId: course.id, expiresAt: minutesFromNow(-60) });
    await enroll(ctx.db, { userId: gone.id, courseId: course.id, status: 'revoked' });

    const list = await ctx.app.inject({ method: 'GET', url: `/v1/admin/courses/${course.id}/students`, headers: admin.headers });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(2);
    expect(list.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ enrollmentId: access.id, student: { id: asha.id, fullName: 'Asha Verma', phone: '+919876543210' }, isActive: true }),
        expect.objectContaining({ student: expect.objectContaining({ id: ravi.id }), isActive: false }),
      ]),
    );

    await ctx.app.inject({ method: 'DELETE', url: `/v1/admin/enrollments/${access.id}`, headers: admin.headers });
    const after = await ctx.app.inject({ method: 'GET', url: `/v1/admin/courses/${course.id}/students`, headers: admin.headers });
    expect(after.json().map((r: { student: { id: string } }) => r.student.id)).toEqual([ravi.id]);
  });

  it('keeps the course student list for admins only', async () => {
    const { course } = await createCourse(ctx.db);
    const teacher = await createTeacher(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: `/v1/admin/courses/${course.id}/students`, headers: teacher.headers });
    expect(res.statusCode).toBe(403);
  });

  it("shows a student's batches on their page", async () => {
    const teacher = await createTeacher(ctx);
    const student = await createStudent(ctx);
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId, name: 'Morning Batch' });
    await addMember(ctx.db, batch.id, student.id);

    const res = await ctx.app.inject({ method: 'GET', url: `/v1/admin/students/${student.id}`, headers: admin.headers });

    expect(res.json().batches).toEqual([expect.objectContaining({ id: batch.id, name: 'Morning Batch', status: 'active', mode: 'online' })]);
  });
});

describe('deleting doubts and replies', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function setup() {
    const teacher = await createTeacher(ctx);
    const { course } = await createCourse(ctx.db, { teacherId: teacher.teacherId });
    const asker = await createStudent(ctx, { fullName: 'Asha Verma' });
    const classmate = await createStudent(ctx, { fullName: 'Ravi Kumar' });
    await enroll(ctx.db, { userId: asker.id, courseId: course.id });
    await enroll(ctx.db, { userId: classmate.id, courseId: course.id });
    const doubt = (
      await ctx.app.inject({
        method: 'POST',
        url: `/v1/courses/${course.id}/doubts`,
        headers: asker.headers,
        payload: { title: 'How do I price?', body: 'Cost plus what margin?' },
      })
    ).json();
    const reply = (
      await ctx.app.inject({ method: 'POST', url: `/v1/doubts/${doubt.id}/replies`, headers: classmate.headers, payload: { body: 'Buy my course!' } })
    ).json();
    return { teacher, asker, classmate, doubt, reply };
  }

  const del = (user: TestUser, url: string) => ctx.app.inject({ method: 'DELETE', url, headers: user.headers });

  it("lets the course teacher remove a reply and a doubt; other students can't", async () => {
    const { teacher, asker, doubt, reply } = await setup();

    expect((await del(asker, `/v1/doubt-replies/${reply.id}`)).statusCode).toBe(403);
    expect((await del(teacher, `/v1/doubt-replies/${reply.id}`)).statusCode).toBe(200);
    const thread = await ctx.app.inject({ method: 'GET', url: `/v1/doubts/${doubt.id}`, headers: teacher.headers });
    expect(thread.json().replies).toEqual([]);

    expect((await del(teacher, `/v1/doubts/${doubt.id}`)).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: `/v1/doubts/${doubt.id}`, headers: teacher.headers })).statusCode).toBe(404);
  });

  it('lets students delete only their own doubts and replies', async () => {
    const { asker, classmate, doubt, reply } = await setup();

    expect((await del(classmate, `/v1/doubts/${doubt.id}`)).statusCode).toBe(403);
    expect((await del(classmate, `/v1/doubt-replies/${reply.id}`)).statusCode).toBe(200);
    expect((await del(asker, `/v1/doubts/${doubt.id}`)).statusCode).toBe(200);
  });
});

describe('store review login', () => {
  let ctx: TestContext;
  const sent: string[] = [];
  const whatsapp: OtpChannel = {
    name: 'whatsapp',
    provider: 'fake-whatsapp',
    async send(phone) {
      sent.push(phone);
    },
  };

  beforeAll(async () => {
    ctx = await createTestContext({
      codeLogin: { otpChannels: [whatsapp], review: { phone: normalizeIndianPhone('9000000001')!, code: '246810' } },
    });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    sent.length = 0;
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (url: string, payload: object) => ctx.app.inject({ method: 'POST', url, payload });

  it('sends nothing to the review number and logs it in with the review code', async () => {
    const asked = await post('/v1/auth/otp/send', { phone: '9000000001' });
    expect(asked.statusCode).toBe(200);
    expect(asked.json().channel).toBe('whatsapp');
    expect(sent).toEqual([]);

    const res = await post('/v1/auth/otp/verify', { phone: '9000000001', code: '246810' });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile.role).toBe('student');
  });

  it('does not let any other number use the review code', async () => {
    await post('/v1/auth/otp/send', { phone: '9876543210' });
    expect(sent).toHaveLength(1);

    const res = await post('/v1/auth/otp/verify', { phone: '9876543210', code: '246810' });
    expect(res.statusCode).toBe(401);
  });

  it('refuses the review number with a wrong code', async () => {
    const res = await post('/v1/auth/otp/verify', { phone: '9000000001', code: '111111' });
    expect(res.statusCode).toBe(401);
  });
});
