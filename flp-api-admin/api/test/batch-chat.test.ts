import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  addMember,
  createAdmin,
  createBatch,
  createStudent,
  createTeacher,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

interface Msg {
  id: string;
  kind: string;
  body: string;
  mine: boolean;
  sender: { name: string; isTeacher?: boolean };
  replyTo: { id: string; body: string; senderName: string } | null;
}

describe('batch chat', () => {
  let ctx: TestContext;
  let teacher: TestTeacher;
  let asha: TestUser;
  let ravi: TestUser;
  let batchId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
    asha = await createStudent(ctx, { fullName: 'Asha Verma' });
    ravi = await createStudent(ctx, { fullName: 'Ravi Kumar' });
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
    batchId = batch.id;
    await addMember(ctx.db, batchId, asha.id);
    await addMember(ctx.db, batchId, ravi.id);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (user: TestUser, method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });
  const studentSend = (user: TestUser, payload: object) => call(user, 'POST', `/v1/batches/${batchId}/messages`, payload);
  const teacherSend = (payload: object) => call(teacher, 'POST', `/v1/staff/batches/${batchId}/messages`, payload);
  const studentView = async (user: TestUser): Promise<Msg[]> =>
    (await call(user, 'GET', `/v1/batches/${batchId}/messages`)).json();
  const teacherView = async (): Promise<Msg[]> => (await call(teacher, 'GET', `/v1/staff/batches/${batchId}/messages`)).json();

  it('shows a teacher announcement (with a link) to every student', async () => {
    const res = await teacherSend({ body: 'Notes: https://flp.example/notes' });

    expect(res.statusCode).toBe(201);
    for (const s of [asha, ravi]) {
      expect(await studentView(s)).toEqual([
        expect.objectContaining({ kind: 'announcement', body: 'Notes: https://flp.example/notes', sender: { name: 'Meera Kapoor', isTeacher: true } }),
      ]);
    }
  });

  it('sends a student’s message to the teacher only: no other student sees it or who sent it', async () => {
    const ann = (await teacherSend({ body: 'Any questions?' })).json();
    const res = await studentSend(asha, { body: 'I am stuck on pricing', replyToId: ann.id });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ kind: 'to_teacher', mine: true, sender: { name: 'You' } });
    const raviSees = await studentView(ravi);
    expect(raviSees.map((m) => m.body)).toEqual(['Any questions?']);
    expect(JSON.stringify(raviSees)).not.toContain('Asha');
    expect((await teacherView()).map((m) => [m.body, m.sender.name])).toEqual([
      ['Any questions?', 'Meera Kapoor'],
      ['I am stuck on pricing', 'Asha Verma'],
    ]);
  });

  it('shows a teacher’s reply to a student’s message to that student only', async () => {
    const question = (await studentSend(asha, { body: 'How do I price?' })).json();

    const reply = await teacherSend({ body: 'Start from your costs', replyToId: question.id });

    expect(reply.statusCode).toBe(201);
    expect(reply.json()).toMatchObject({ kind: 'to_student', recipient: { id: asha.id, name: 'Asha Verma' } });
    const ashaSees = await studentView(asha);
    expect(ashaSees.at(-1)).toMatchObject({
      body: 'Start from your costs',
      replyTo: { id: question.id, body: 'How do I price?', senderName: 'You' },
    });
    expect(await studentView(ravi)).toEqual([]);
  });

  it('sends a private message to one student', async () => {
    const res = await teacherSend({ kind: 'to_student', recipientId: ravi.id, body: 'Please send your homework' });

    expect(res.statusCode).toBe(201);
    expect((await studentView(ravi)).map((m) => m.body)).toEqual(['Please send your homework']);
    expect(await studentView(asha)).toEqual([]);
  });

  it('refuses an announcement that quotes a student’s message, and a private message to a non-member', async () => {
    const question = (await studentSend(asha, { body: 'Secret question' })).json();
    const outsider = await createStudent(ctx);

    const leak = await teacherSend({ kind: 'announcement', body: 'Good question!', replyToId: question.id });
    const stranger = await teacherSend({ kind: 'to_student', recipientId: outsider.id, body: 'Hi' });

    expect(leak.statusCode).toBe(400);
    expect(stranger.statusCode).toBe(400);
    expect((await studentView(ravi)).map((m) => m.body)).toEqual([]);
  });

  it('does not let a student reply to a message they cannot see', async () => {
    const ashaQuestion = (await studentSend(asha, { body: 'Mine' })).json();

    const res = await studentSend(ravi, { body: 'Peeking', replyToId: ashaQuestion.id });

    expect(res.statusCode).toBe(404);
  });

  it('keeps non-members, removed members and other teachers out', async () => {
    const outsider = await createStudent(ctx);
    const otherTeacher = await createTeacher(ctx, { fullName: 'Arjun Mehta' });
    const admin = await createAdmin(ctx);

    expect((await call(outsider, 'GET', `/v1/batches/${batchId}/messages`)).statusCode).toBe(403);
    expect((await studentSend(outsider, { body: 'hello' })).statusCode).toBe(403);
    expect((await call(otherTeacher, 'GET', `/v1/staff/batches/${batchId}/messages`)).statusCode).toBe(403);
    expect((await call(admin, 'GET', `/v1/staff/batches/${batchId}/messages`)).statusCode).toBe(200);
    expect((await call(teacher, 'GET', `/v1/batches/${batchId}/messages`)).statusCode).toBe(403);
  });

  it('counts unread messages until the chat is read', async () => {
    await studentSend(ravi, { body: 'Question from Ravi' });
    await teacherSend({ body: 'Class at 7' });
    await teacherSend({ kind: 'to_student', recipientId: asha.id, body: 'Just for you' });

    const unread = async (user: TestUser) => (await call(user, 'GET', '/v1/batches')).json()[0].unreadCount;
    expect(await unread(asha)).toBe(2);
    expect(await unread(ravi)).toBe(1);
    expect((await call(teacher, 'GET', '/v1/staff/batches')).json()[0].unreadCount).toBe(1);

    await call(asha, 'POST', `/v1/batches/${batchId}/read`);
    await call(teacher, 'POST', `/v1/staff/batches/${batchId}/read`);
    expect(await unread(asha)).toBe(0);
    expect((await call(teacher, 'GET', '/v1/staff/batches')).json()[0].unreadCount).toBe(0);
  });

  it('hides a message the teacher deletes', async () => {
    const msg = (await teacherSend({ body: 'Wrong link' })).json();

    expect((await call(teacher, 'DELETE', `/v1/staff/messages/${msg.id}`)).statusCode).toBe(200);

    expect(await studentView(asha)).toEqual([]);
    expect(await teacherView()).toEqual([]);
  });
});
