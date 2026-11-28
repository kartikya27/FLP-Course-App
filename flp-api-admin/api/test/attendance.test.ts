import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { batchMembers, classAttendance } from '../src/db/schema/index.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  addMember,
  createAdmin,
  createBatch,
  createLiveClass,
  createStudent,
  createTeacher,
  minutesFromNow,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('attendance', () => {
  let ctx: TestContext;
  let teacher: TestTeacher;
  let asha: TestUser;
  let ravi: TestUser;
  let batchId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    teacher = await createTeacher(ctx);
    asha = await createStudent(ctx, { fullName: 'Asha Verma' });
    ravi = await createStudent(ctx, { fullName: 'Ravi Offline' });
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
    batchId = batch.id;
    await addMember(ctx.db, batchId, asha.id);
    await addMember(ctx.db, batchId, ravi.id);
    await ctx.db.update(batchMembers).set({ mode: 'offline' }).where(eq(batchMembers.userId, ravi.id));
  });

  // A batch class that is live now (started 5 minutes ago) with a Zoom link.
  const liveNow = () =>
    createLiveClass(ctx.db, {
      batchId,
      teacherId: teacher.teacherId,
      startsAt: minutesFromNow(-5),
      durationMinutes: 60,
      zoomMeetingId: '900000001',
      zoomJoinUrl: 'https://zoom.us/j/900000001',
    });

  const sheet = (classId: string, headers = teacher.headers) =>
    ctx.app.inject({ method: 'GET', url: `/v1/staff/live-classes/${classId}/attendance`, headers });
  const mark = (classId: string, marks: object[], headers = teacher.headers) =>
    ctx.app.inject({ method: 'PUT', url: `/v1/staff/live-classes/${classId}/attendance`, headers, payload: { marks } });
  const join = (classId: string, user: TestUser) =>
    ctx.app.inject({ method: 'POST', url: `/v1/live-classes/${classId}/join`, headers: user.headers });
  const chooseMode = (classId: string, user: TestUser, mode: string) =>
    ctx.app.inject({ method: 'PUT', url: `/v1/live-classes/${classId}/attendance-mode`, headers: user.headers, payload: { mode } });
  const studentOf = (body: { students: Array<{ userId: string }> }, user: TestUser) =>
    body.students.find((s) => s.userId === user.id) as Record<string, unknown>;

  it('lists the batch on the sheet with each student’s mode, nobody marked yet', async () => {
    const c = await liveNow();

    const res = await sheet(c.id);

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.canMark).toBe(true);
    expect(body.counts).toEqual({ total: 2, present: 0, absent: 0, unmarked: 2, offline: 1 });
    expect(studentOf(body, asha)).toMatchObject({ fullName: 'Asha Verma', memberMode: 'online', mode: 'online', status: null });
    expect(studentOf(body, ravi)).toMatchObject({ memberMode: 'offline', mode: 'offline', status: null });
  });

  it('marks a student present (online) when they join from the app', async () => {
    const c = await liveNow();

    expect((await join(c.id, asha)).statusCode).toBe(200);

    const asOnSheet = studentOf((await sheet(c.id)).json(), asha);
    expect(asOnSheet).toMatchObject({ status: 'present', mode: 'online', auto: true, markedByName: null });
    expect(asOnSheet.joinedAt).not.toBeNull();
  });

  it('lets the teacher mark offline students present and others absent', async () => {
    const c = await liveNow();

    const res = await mark(c.id, [
      { userId: ravi.id, status: 'present' },
      { userId: asha.id, status: 'absent' },
    ]);

    expect(res.statusCode).toBe(200);
    expect(res.json().counts).toMatchObject({ present: 1, absent: 1, unmarked: 0 });
    expect(studentOf(res.json(), ravi)).toMatchObject({ status: 'present', mode: 'offline', auto: false, markedByName: 'Meera Kapoor' });
  });

  it("keeps the teacher's mark when the student joins afterwards", async () => {
    const c = await liveNow();
    await mark(c.id, [{ userId: asha.id, status: 'absent' }]);

    await join(c.id, asha);

    const asOnSheet = studentOf((await sheet(c.id)).json(), asha);
    expect(asOnSheet.status).toBe('absent');
    expect(asOnSheet.joinedAt).not.toBeNull();
  });

  it('clears a mark', async () => {
    const c = await liveNow();
    await mark(c.id, [{ userId: asha.id, status: 'present' }]);

    const res = await mark(c.id, [{ userId: asha.id, status: null }]);

    expect(studentOf(res.json(), asha)).toMatchObject({ status: null, markedByName: null });
  });

  it('lets a student choose offline for one class, then locks it once the teacher marks', async () => {
    const c = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(120) });

    const chosen = await chooseMode(c.id, asha, 'offline');
    expect(chosen.statusCode).toBe(200);
    expect(chosen.json()).toEqual({ mode: 'offline', modeChosen: true, status: null, canChangeMode: true });

    const onSheet = studentOf((await sheet(c.id)).json(), asha);
    expect(onSheet).toMatchObject({ mode: 'offline', modeChosen: true, memberMode: 'online' });

    // Marking opens 15 minutes before the start.
    expect((await mark(c.id, [{ userId: asha.id, status: 'present' }])).json().error.code).toBe('NOT_STARTED');

    await ctx.db.execute(sql`update live_classes set starts_at = now() - interval '1 minute' where id = ${c.id}`);
    await mark(c.id, [{ userId: asha.id, status: 'present' }]);
    const locked = await chooseMode(c.id, asha, 'online');
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error.code).toBe('ALREADY_MARKED');
  });

  it("refuses a mode choice after the class and from someone outside the batch", async () => {
    const over = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-120), durationMinutes: 60 });
    expect((await chooseMode(over.id, asha, 'offline')).json().error.code).toBe('CLASS_OVER');

    const outsider = await createStudent(ctx, { fullName: 'Not In Batch' });
    const c = await liveNow();
    expect((await chooseMode(c.id, outsider, 'offline')).statusCode).toBe(403);
    expect((await mark(c.id, [{ userId: outsider.id, status: 'present' }])).statusCode).toBe(400);
  });

  it("keeps another teacher's classes off limits", async () => {
    const other = await createTeacher(ctx, { fullName: 'Other Teacher' });
    const c = await liveNow();

    expect((await sheet(c.id, other.headers)).statusCode).toBe(403);
    expect((await mark(c.id, [{ userId: asha.id, status: 'present' }], other.headers)).statusCode).toBe(403);
    expect((await sheet(c.id, asha.headers)).statusCode).toBe(403);
  });

  it('shows the student their mode, marks and totals in the app', async () => {
    const past = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-180), durationMinutes: 60 });
    const past2 = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-120), durationMinutes: 30 });
    const next = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(60) });
    await mark(past.id, [{ userId: ravi.id, status: 'present' }]);
    await mark(past2.id, [{ userId: ravi.id, status: 'absent' }]);

    const res = await ctx.app.inject({ method: 'GET', url: `/v1/batches/${batchId}`, headers: ravi.headers });

    const body = res.json();
    expect(body.myMode).toBe('offline');
    expect(body.attendance).toEqual({ held: 2, present: 1, absent: 1 });
    const byId = Object.fromEntries(body.sessions.map((s: { id: string; attendance: object }) => [s.id, s.attendance]));
    expect(byId[past.id]).toEqual({ mode: 'offline', modeChosen: false, status: 'present', canChangeMode: false });
    expect(byId[next.id]).toEqual({ mode: 'offline', modeChosen: false, status: null, canChangeMode: true });
    expect(body.nextClass.attendance.mode).toBe('offline');

    const detail = await ctx.app.inject({ method: 'GET', url: `/v1/live-classes/${next.id}`, headers: ravi.headers });
    expect(detail.json().attendance).toEqual({ mode: 'offline', modeChosen: false, status: null, canChangeMode: true });
  });

  it('builds the batch register with percentages, and the members list shows them', async () => {
    const a = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-300), durationMinutes: 60 });
    const b = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-200), durationMinutes: 60 });
    await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(600) });
    await mark(a.id, [
      { userId: asha.id, status: 'present' },
      { userId: ravi.id, status: 'present' },
    ]);
    await mark(b.id, [{ userId: asha.id, status: 'present' }, { userId: ravi.id, status: 'absent' }]);

    const register = (await ctx.app.inject({ method: 'GET', url: `/v1/staff/batches/${batchId}/attendance`, headers: teacher.headers })).json();

    expect(register.classes.map((c: { id: string }) => c.id)).toEqual([a.id, b.id]);
    const ashaRow = register.students.find((s: { userId: string }) => s.userId === asha.id);
    const raviRow = register.students.find((s: { userId: string }) => s.userId === ravi.id);
    expect(ashaRow).toMatchObject({ held: 2, present: 2, absent: 0, percent: 100, mode: 'online' });
    expect(raviRow).toMatchObject({ held: 2, present: 1, absent: 1, percent: 50, mode: 'offline' });
    expect(raviRow.marks[b.id]).toEqual({ status: 'absent', mode: 'offline' });

    const detail = (await ctx.app.inject({ method: 'GET', url: `/v1/staff/batches/${batchId}`, headers: teacher.headers })).json();
    const member = detail.members.find((m: { id: string }) => m.id === ravi.id);
    expect(member).toMatchObject({ mode: 'offline', attendance: { held: 2, present: 1, percent: 50 } });
  });

  it("lists classes to take attendance for, with counts, for the teacher's own classes", async () => {
    const c = await liveNow();
    await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(600) });
    await join(c.id, asha);

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/staff/attendance/classes', headers: teacher.headers });

    expect(res.json()).toEqual([
      expect.objectContaining({ id: c.id, students: 2, present: 1, absent: 0, status: 'live', batch: { id: batchId, name: 'Evening Batch' } }),
    ]);
  });

  it("changes a member's usual mode, and the admin can add a student as offline", async () => {
    const patched = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/staff/batches/${batchId}/members/${asha.id}`,
      headers: teacher.headers,
      payload: { mode: 'offline' },
    });
    expect(patched.json()).toEqual({ userId: asha.id, mode: 'offline' });

    const admin = await createAdmin(ctx);
    const newcomer = await createStudent(ctx, { fullName: 'New Offline' });
    const added = await ctx.app.inject({
      method: 'POST',
      url: `/v1/admin/batches/${batchId}/members`,
      headers: admin.headers,
      payload: { userId: newcomer.id, mode: 'offline' },
    });
    expect(added.statusCode).toBe(201);
    const [row] = await ctx.db
      .select({ mode: batchMembers.mode })
      .from(batchMembers)
      .where(and(eq(batchMembers.batchId, batchId), eq(batchMembers.userId, newcomer.id)));
    expect(row!.mode).toBe('offline');
  });

  it('records nothing when staff press join', async () => {
    const c = await liveNow();
    const admin = await createAdmin(ctx);

    await join(c.id, admin);

    expect(await ctx.db.select().from(classAttendance)).toHaveLength(0);
  });

  describe('report export', () => {
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const report = (query: string, headers = teacher.headers) =>
      ctx.app.inject({ method: 'GET', url: `/v1/staff/attendance/report?from=2026-01-01&to=${today}&${query}`, headers });
    const lines = (csv: string) => csv.replace(/^\uFEFF/, '').trim().split('\r\n');

    it('exports one row per student per class, without numbers for a teacher', async () => {
      const c = await liveNow();
      await join(c.id, asha);
      await mark(c.id, [{ userId: ravi.id, status: 'absent' }]);

      const res = await report('format=detailed');

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="flp-attendance-detailed-2026-01-01-to-/);
      const [header, ...rows] = lines(res.body);
      expect(header).toBe('Date,Time (IST),Class,Batch,Teacher,Student,Attended,Attendance,Marked by,Joined from the app at');
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.includes('Asha Verma'))).toMatch(/Online,Present,Joined from the app,/);
      expect(rows.find((r) => r.includes('Ravi Offline'))).toMatch(/Offline,Absent,Meera Kapoor,$/);
    });

    it('gives the admin the mobile numbers', async () => {
      await ctx.db.execute(sql`update profiles set phone = '+919876543210' where id = ${asha.id}`);
      await liveNow();
      const admin = await createAdmin(ctx);

      const [header, ...rows] = lines((await report('format=detailed', admin.headers)).body);

      expect(header).toContain('Student,Mobile,Attended');
      expect(rows.find((r) => r.includes('Asha Verma'))).toContain('+919876543210');
    });

    it('exports a batch register with a column per class and totals', async () => {
      const a = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-300), durationMinutes: 60 });
      const b = await createLiveClass(ctx.db, { batchId, teacherId: teacher.teacherId, startsAt: minutesFromNow(-200), durationMinutes: 60 });
      await mark(a.id, [{ userId: asha.id, status: 'present' }, { userId: ravi.id, status: 'present' }]);
      await mark(b.id, [{ userId: asha.id, status: 'present' }, { userId: ravi.id, status: 'absent' }]);

      const [header, ...rows] = lines((await report(`format=register&batchId=${batchId}`)).body);

      expect(header!.startsWith('Student,Usually attends,')).toBe(true);
      expect(header!.endsWith(',Classes held,Present,Absent,Attendance %')).toBe(true);
      expect(rows).toContain('Asha Verma,Online,P,P,2,2,0,100%');
      expect(rows).toContain('Ravi Offline,Offline,P (offline),A (offline),2,1,1,50%');
    });

    it('needs a batch for the register, and keeps other teachers out', async () => {
      expect((await report('format=register')).json().error.message).toBe('Choose a batch for the register');
      const other = await createTeacher(ctx, { fullName: 'Other Teacher' });
      expect((await report(`format=detailed&batchId=${batchId}`, other.headers)).statusCode).toBe(403);
    });

    it("never lets a student's name run as a spreadsheet formula", async () => {
      await ctx.db.execute(sql`update profiles set full_name = '=HYPERLINK("http://x","y")' where id = ${asha.id}`);
      await liveNow();

      const body = (await report('format=detailed')).body;

      expect(body).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    });

    it('refuses a range longer than a year', async () => {
      const res = await ctx.app.inject({ method: 'GET', url: '/v1/staff/attendance/report?from=2024-01-01&to=2026-01-01', headers: teacher.headers });
      expect(res.json().error.message).toBe('Pick at most a year at a time');
    });
  });
});
