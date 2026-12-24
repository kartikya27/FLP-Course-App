import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lessons } from '../src/db/schema/index.js';
import { remindUpcomingClasses } from '../src/jobs/class-reminders.js';
import type { FileStorage } from '../src/modules/files/bunny-storage.js';
import type { PushMessage, PushSender } from '../src/modules/notifications/push.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  addMember,
  completeLesson,
  createAdmin,
  createBatch,
  createCourse,
  createLiveClass,
  createStudent,
  createTeacher,
  enroll,
  minutesFromNow,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

// Remembers every push instead of sending it.
function createFakePush(): PushSender & { sent: PushMessage[] } {
  const sent: PushMessage[] = [];
  const send: PushSender = async (messages) => {
    sent.push(...messages);
    return { invalidTokens: [] };
  };
  return Object.assign(send, { sent });
}

function createFakeStorage(): FileStorage & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    async put(path, body) {
      files.set(path, body);
    },
    async get(path) {
      const f = files.get(path);
      if (!f) throw new Error('missing');
      return f;
    },
    async remove(path) {
      files.delete(path);
    },
  };
}

const PDF = Buffer.from('%PDF-1.4\n% test file\n');

describe('phones, notifications and PDF lessons', () => {
  let ctx: TestContext;
  let push: ReturnType<typeof createFakePush>;
  let storage: ReturnType<typeof createFakeStorage>;

  beforeAll(async () => {
    push = createFakePush();
    storage = createFakeStorage();
    ctx = await createTestContext({ push, storage });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    push.sent.length = 0;
    storage.files.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const inject = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, headers: Record<string, string>, payload?: object) =>
    ctx.app.inject({ method, url, headers, ...(payload ? { payload } : {}) });

  const registerPhone = async (headers: Record<string, string>, deviceId: string, pushToken?: string) => {
    const res = await inject('POST', '/v1/me/device-session', headers, {
      deviceId,
      platform: 'android',
      deviceName: 'Test phone',
      ...(pushToken ? { pushToken } : {}),
    });
    expect(res.statusCode).toBe(200);
    return { ...headers, 'x-device-session': res.json().sessionId as string };
  };

  describe('one phone per student', () => {
    it('signs the first phone out when the student signs in on another', async () => {
      const student = await createStudent(ctx);
      const phone1 = await registerPhone(student.headers, 'device-one-1234', 'token-phone-1-xxxxxxxx');
      expect((await inject('GET', '/v1/me', phone1)).statusCode).toBe(200);

      const phone2 = await registerPhone(student.headers, 'device-two-1234', 'token-phone-2-xxxxxxxx');

      const old = await inject('GET', '/v1/me', phone1);
      expect(old.statusCode).toBe(401);
      expect(old.json()).toMatchObject({ error: { code: 'SESSION_REPLACED' } });
      expect((await inject('GET', '/v1/me', phone2)).statusCode).toBe(200);
      // The old phone was told at once.
      expect(push.sent).toEqual([{ token: 'token-phone-1-xxxxxxxx', data: { kind: 'session_replaced' } }]);
    });

    it('refuses a request without the phone once one is registered', async () => {
      const student = await createStudent(ctx);
      await registerPhone(student.headers, 'device-one-1234');

      const res = await inject('GET', '/v1/my/courses', student.headers);

      expect(res.statusCode).toBe(401);
    });

    it('lets the same phone sign in again without signing itself out', async () => {
      const student = await createStudent(ctx);
      const first = await registerPhone(student.headers, 'device-one-1234');
      const again = await registerPhone(student.headers, 'device-one-1234');

      expect(again['x-device-session']).toBe(first['x-device-session']);
      expect((await inject('GET', '/v1/me', again)).statusCode).toBe(200);
    });

    it('does not limit staff to one device', async () => {
      const admin = await createAdmin(ctx);
      const a = await registerPhone(admin.headers, 'device-one-1234');
      await registerPhone(admin.headers, 'device-two-1234');

      expect((await inject('GET', '/v1/me', a)).statusCode).toBe(200);
      expect((await inject('GET', '/v1/admin/dashboard', admin.headers)).statusCode).toBe(200);
    });

    it('stops pushes to a phone that signed out', async () => {
      const student = await createStudent(ctx);
      const admin = await createAdmin(ctx);
      const phone = await registerPhone(student.headers, 'device-one-1234', 'token-phone-1-xxxxxxxx');
      await inject('DELETE', '/v1/me/device-session', phone);

      await inject('POST', '/v1/admin/notifications', admin.headers, { audience: 'all', title: 'Hello there', body: 'A message' });

      expect(push.sent).toEqual([]);
    });
  });

  describe('notifications', () => {
    it('sends an admin notification to a batch only, lists it and counts it unread until read', async () => {
      const admin = await createAdmin(ctx);
      const teacher = await createTeacher(ctx);
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
      const member = await createStudent(ctx, { phone: '+919876500011' });
      const outsider = await createStudent(ctx, { phone: '+919876500012' });
      await addMember(ctx.db, batch.id, member.id);
      const memberPhone = await registerPhone(member.headers, 'member-phone-1', 'token-member-xxxxxxxx');

      const sent = await inject('POST', '/v1/admin/notifications', admin.headers, {
        audience: 'batch',
        batchId: batch.id,
        title: 'Class moved',
        body: 'Tonight’s class starts at 8 PM.',
      });

      expect(sent.statusCode).toBe(201);
      expect(sent.json()).toEqual({ recipients: 1 });
      expect(push.sent).toEqual([
        expect.objectContaining({ token: 'token-member-xxxxxxxx', title: 'Class moved', body: 'Tonight’s class starts at 8 PM.' }),
      ]);
      const list = (await inject('GET', '/v1/notifications', memberPhone)).json();
      expect(list).toEqual([expect.objectContaining({ title: 'Class moved', isRead: false, kind: 'announcement' })]);
      expect((await inject('GET', '/v1/notifications', outsider.headers)).json()).toEqual([]);
      expect((await inject('GET', '/v1/notifications/unread-count', memberPhone)).json()).toEqual({ count: 1 });

      await inject('POST', '/v1/notifications/read', memberPhone, {});

      expect((await inject('GET', '/v1/notifications/unread-count', memberPhone)).json()).toEqual({ count: 0 });
      const history = (await inject('GET', '/v1/admin/notifications', admin.headers)).json();
      expect(history).toEqual([expect.objectContaining({ title: 'Class moved', audience: 'batch', recipients: 1 })]);
    });

    it('says so when nobody would get a notification', async () => {
      const admin = await createAdmin(ctx);
      const { course } = await createCourse(ctx.db);

      const res = await inject('POST', '/v1/admin/notifications', admin.headers, {
        audience: 'course',
        courseId: course.id,
        title: 'Hello there',
        body: 'Nobody bought this yet',
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'NO_RECIPIENTS' } });
    });

    it('is for admins only', async () => {
      const student = await createStudent(ctx);

      const res = await inject('POST', '/v1/admin/notifications', student.headers, { audience: 'all', title: 'Hello', body: 'Hello' });

      expect(res.statusCode).toBe(403);
    });

    it('tells batch members about a teacher announcement, and a private message only to its student', async () => {
      const teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
      const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId, name: 'Evening Batch' });
      const a = await createStudent(ctx, { phone: '+919876500021' });
      const b = await createStudent(ctx, { phone: '+919876500022' });
      await addMember(ctx.db, batch.id, a.id);
      await addMember(ctx.db, batch.id, b.id);

      await inject('POST', `/v1/staff/batches/${batch.id}/messages`, teacher.headers, { body: 'Notes are up' });
      await inject('POST', `/v1/staff/batches/${batch.id}/messages`, teacher.headers, { body: 'Well done today', recipientId: a.id });

      const forA = (await inject('GET', '/v1/notifications', a.headers)).json();
      const forB = (await inject('GET', '/v1/notifications', b.headers)).json();
      expect(forA.map((n: { title: string }) => n.title)).toEqual(['Meera Kapoor sent you a message', 'Evening Batch: new announcement']);
      expect(forB.map((n: { body: string }) => n.body)).toEqual(['Notes are up']);
      expect(forA[0].data).toEqual({ screen: 'Batch', batchId: batch.id });
    });

    it('reminds students ten minutes before their class, once', async () => {
      const student = await createStudent(ctx);
      const { course } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });
      await createLiveClass(ctx.db, { courseId: course.id, title: 'Pricing live', startsAt: minutesFromNow(8) });
      await createLiveClass(ctx.db, { courseId: course.id, title: 'Later', startsAt: minutesFromNow(60) });

      const first = await remindUpcomingClasses({ db: ctx.db, notifier: ctx.app.notifier });
      const second = await remindUpcomingClasses({ db: ctx.db, notifier: ctx.app.notifier });

      expect([first, second]).toEqual([1, 0]);
      const list = (await inject('GET', '/v1/notifications', student.headers)).json();
      expect(list).toEqual([expect.objectContaining({ kind: 'class_reminder', title: 'Class starts soon' })]);
      expect(list[0].body).toMatch(/^Pricing live starts at \d{1,2}:\d{2} (AM|PM)\. You can join now\.$/);
    });
  });

  describe('PDF lessons', () => {
    const pdfCourse = () =>
      createCourse(ctx.db, {
        sections: [
          {
            title: 'Notes',
            lessons: [
              { title: 'Intro', durationSeconds: 60 },
              { title: 'Workbook', type: 'pdf', durationSeconds: null },
            ],
          },
        ],
      });
    const upload = (lessonId: string, headers: Record<string, string>, body: Buffer) =>
      ctx.app.inject({
        method: 'PUT',
        url: `/v1/admin/lessons/${lessonId}/pdf`,
        headers: { ...headers, 'content-type': 'application/pdf' },
        payload: body,
      });

    it('stores an uploaded PDF privately and gives it only to a student who may open the lesson', async () => {
      const admin = await createAdmin(ctx);
      const { course, lessons: [intro, workbook] } = await pdfCourse();
      const buyer = await createStudent(ctx, { phone: '+919876500031' });
      const stranger = await createStudent(ctx, { phone: '+919876500032' });
      await enroll(ctx.db, { userId: buyer.id, courseId: course.id });

      const res = await upload(workbook!.id, admin.headers, PDF);
      const beforeIntro = await inject('GET', `/v1/lessons/${workbook!.id}/document`, buyer.headers);
      await completeLesson(ctx.db, buyer.id, intro!.id);
      const doc = await inject('GET', `/v1/lessons/${workbook!.id}/document`, buyer.headers);
      const denied = await inject('GET', `/v1/lessons/${workbook!.id}/document`, stranger.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ hasFile: true, sizeBytes: PDF.length });
      const [row] = await ctx.db.select().from(lessons).where(eq(lessons.id, workbook!.id));
      expect(storage.files.get(row!.filePath!)).toEqual(PDF);
      expect(beforeIntro.statusCode).toBe(403);
      expect(doc.statusCode).toBe(200);
      expect(doc.headers['content-type']).toBe('application/pdf');
      expect(doc.headers['cache-control']).toBe('private, no-store');
      expect(doc.rawPayload).toEqual(PDF);
      expect(denied.statusCode).toBe(403);
    });

    it('replaces the old file on a new upload', async () => {
      const admin = await createAdmin(ctx);
      const { lessons: [, workbook] } = await pdfCourse();

      await upload(workbook!.id, admin.headers, PDF);
      await upload(workbook!.id, admin.headers, Buffer.from('%PDF-1.7\nnewer'));

      expect(storage.files.size).toBe(1);
    });

    it('refuses a file that is not a PDF, and a lesson that is not a PDF lesson', async () => {
      const admin = await createAdmin(ctx);
      const { lessons: [intro, workbook] } = await pdfCourse();

      const notPdf = await upload(workbook!.id, admin.headers, Buffer.from('hello'));
      const videoLesson = await upload(intro!.id, admin.headers, PDF);

      expect(notPdf.json()).toMatchObject({ error: { code: 'NOT_A_PDF' } });
      expect(videoLesson.json()).toMatchObject({ error: { code: 'NOT_A_PDF_LESSON' } });
    });

    it('lets only admins upload', async () => {
      const student = await createStudent(ctx);
      const { lessons: [, workbook] } = await pdfCourse();

      expect((await upload(workbook!.id, student.headers, PDF)).statusCode).toBe(403);
    });
  });
});
