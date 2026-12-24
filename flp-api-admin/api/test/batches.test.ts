import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { liveClasses } from '../src/db/schema/index.js';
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
  minutesFromNow,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('batches', () => {
  let ctx: TestContext;
  let zoom: FakeZoom;
  let admin: TestUser;
  let teacher: TestTeacher;

  beforeAll(async () => {
    zoom = createFakeZoom();
    ctx = await createTestContext({ zoomApi: zoom });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    zoom.reset();
    admin = await createAdmin(ctx);
    teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (user: TestUser, method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });

  describe('admin', () => {
    it('creates a batch for a course and teacher, and lists it', async () => {
      const { course } = await createCourse(ctx.db, { title: 'Start Your Home Business' });

      const res = await call(admin, 'POST', '/v1/admin/batches', {
        name: 'Evening Batch',
        courseId: course.id,
        teacherId: teacher.teacherId,
        startsOn: '2030-01-06',
        capacity: 5,
      });

      expect(res.statusCode).toBe(201);
      const list = (await call(admin, 'GET', '/v1/admin/batches')).json();
      expect(list).toEqual([
        expect.objectContaining({
          name: 'Evening Batch',
          course: { id: course.id, title: 'Start Your Home Business' },
          teacher: { id: teacher.teacherId, fullName: 'Meera Kapoor' },
          capacity: 5,
          memberCount: 0,
          status: 'active',
        }),
      ]);
      expect((await call(teacher, 'GET', '/v1/admin/batches')).statusCode).toBe(403);
    });

    it('adds and removes students, once each, up to the capacity', async () => {
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId, capacity: 1 });
      const asha = await createStudent(ctx, { fullName: 'Asha Verma' });
      const ravi = await createStudent(ctx, { fullName: 'Ravi Kumar' });
      const url = `/v1/admin/batches/${batch.id}/members`;

      expect((await call(admin, 'POST', url, { userId: asha.id })).statusCode).toBe(201);
      const twice = await call(admin, 'POST', url, { userId: asha.id });
      const full = await call(admin, 'POST', url, { userId: ravi.id });
      const notStudent = await call(admin, 'POST', url, { userId: teacher.id });

      expect(twice.json().error.code).toBe('ALREADY_MEMBER');
      expect(full.json().error.code).toBe('BATCH_FULL');
      expect(notStudent.statusCode).toBe(400);
      expect((await call(admin, 'DELETE', `${url}/${asha.id}`)).statusCode).toBe(200);
      expect((await call(admin, 'POST', url, { userId: ravi.id })).statusCode).toBe(201);
    });
  });

  describe('teacher', () => {
    it('sees only their own batches', async () => {
      const mine = await createBatch(ctx.db, { teacherId: teacher.teacherId, name: 'Mine' });
      const other = await createTeacher(ctx, { fullName: 'Arjun Mehta' });
      const theirs = await createBatch(ctx.db, { teacherId: other.teacherId, name: 'Theirs' });

      const list = (await call(teacher, 'GET', '/v1/staff/batches')).json();

      expect(list.map((b: { name: string }) => b.name)).toEqual(['Mine']);
      expect((await call(teacher, 'GET', `/v1/staff/batches/${mine.id}`)).statusCode).toBe(200);
      expect((await call(teacher, 'GET', `/v1/staff/batches/${theirs.id}`)).statusCode).toBe(403);
      expect((await call(admin, 'GET', '/v1/staff/batches')).json()).toHaveLength(2);
    });

    it('schedules weekly sessions at the same India time, each with its own Zoom meeting', async () => {
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
      // Monday 6 Jan 2031, 7:30 PM IST.
      const first = new Date('2031-01-06T14:00:00.000Z');

      const res = await call(teacher, 'POST', `/v1/staff/batches/${batch.id}/sessions`, {
        title: 'Evening class',
        startsAt: first.toISOString(),
        durationMinutes: 60,
        repeat: { weekdays: [1, 3], count: 4 },
        autoZoom: true,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().map((c: { startsAt: string }) => c.startsAt)).toEqual([
        '2031-01-06T14:00:00.000Z',
        '2031-01-08T14:00:00.000Z',
        '2031-01-13T14:00:00.000Z',
        '2031-01-15T14:00:00.000Z',
      ]);
      const rows = await ctx.db.select().from(liveClasses).where(eq(liveClasses.batchId, batch.id));
      expect(rows.every((r) => r.teacherId === teacher.teacherId && r.courseId === null && r.pricePaise === null)).toBe(true);
      expect(zoom.created).toHaveLength(4);
    });
  });

  describe('students', () => {
    it('lists only the batches a student is in, with the next class', async () => {
      const { course } = await createCourse(ctx.db, { title: 'Start Your Home Business' });
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId, courseId: course.id, name: 'Evening Batch' });
      await createBatch(ctx.db, { teacherId: teacher.teacherId, name: 'Not mine' });
      const student = await createStudent(ctx);
      await addMember(ctx.db, batch.id, student.id);
      const next = await createLiveClass(ctx.db, { batchId: batch.id, title: 'Class 1', startsAt: minutesFromNow(90), teacherId: teacher.teacherId });

      const res = await call(student, 'GET', '/v1/batches');

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([
        expect.objectContaining({
          id: batch.id,
          name: 'Evening Batch',
          course: expect.objectContaining({ title: 'Start Your Home Business' }),
          teacher: expect.objectContaining({ fullName: 'Meera Kapoor' }),
          nextClass: expect.objectContaining({ id: next.id, title: 'Class 1' }),
          unreadCount: 0,
        }),
      ]);
    });

    it('shows and opens batch classes to members only', async () => {
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
      const member = await createStudent(ctx);
      const outsider = await createStudent(ctx);
      await addMember(ctx.db, batch.id, member.id);
      const c = await createLiveClass(ctx.db, { batchId: batch.id, startsAt: minutesFromNow(5), zoomMeetingId: '42', zoomJoinUrl: 'https://zoom.us/j/42' });

      const memberList = (await call(member, 'GET', '/v1/live-classes')).json();
      const outsiderList = (await call(outsider, 'GET', '/v1/live-classes')).json();

      expect(memberList.map((x: { id: string }) => x.id)).toEqual([c.id]);
      expect(memberList[0]).toMatchObject({ hasAccess: true, batch: { id: batch.id, name: 'Evening Batch' }, pricePaise: null });
      expect(outsiderList).toEqual([]);
      expect((await call(outsider, 'GET', `/v1/live-classes/${c.id}`)).statusCode).toBe(404);
      expect((await call(outsider, 'POST', `/v1/live-classes/${c.id}/join`)).statusCode).toBe(404);
      const join = await call(member, 'POST', `/v1/live-classes/${c.id}/join`);
      expect(join.statusCode).toBe(200);
      expect(join.json()).toMatchObject({ meetingNumber: '42', joinUrl: 'https://zoom.us/j/42', signature: null });
    });

    it('loses access when removed from the batch', async () => {
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
      const student = await createStudent(ctx);
      await addMember(ctx.db, batch.id, student.id);
      await call(admin, 'DELETE', `/v1/admin/batches/${batch.id}/members/${student.id}`);

      expect((await call(student, 'GET', `/v1/batches/${batch.id}`)).statusCode).toBe(403);
      expect((await call(student, 'GET', '/v1/batches')).json()).toEqual([]);
    });
  });
});
