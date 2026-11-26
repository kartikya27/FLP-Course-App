import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batches, courses, liveClasses, orders, profiles, teachers } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import type { DeleteAuthUser } from '../auth/demo-auth.js';
import { ownsMeeting, quietly } from '../live/zoom-meetings.js';
import type { ZoomApi } from '../zoom/zoom-api.js';
import { recordAudit } from './audit.js';

const id = z.object({ id: z.uuid() });
const ok = { 200: z.object({ ok: z.literal(true) }) };
// Paid (or refunded) orders are financial records: what they point at is archived or blocked, not deleted.
const settled = inArray(orders.status, ['paid', 'refunded']);

async function countSettled(db: Db, where: ReturnType<typeof and>) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(settled, where));
  return row!.n;
}

// Admins (super admins) delete what was made by mistake; anything with payments is kept.
export const adminDeleteRoutes: FastifyPluginAsyncZod<{ db: Db; zoomApi?: ZoomApi; deleteAuthUser?: DeleteAuthUser }> = async (
  app,
  { db, zoomApi, deleteAuthUser },
) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };
  const audit = (adminId: string, action: string, entityType: string, entityId: string, details?: unknown) =>
    recordAudit(db, { adminId, action, entityType, entityId, details });

  async function endMeetings(log: Parameters<typeof quietly>[0], list: Array<{ zoomMeetingId: string | null; zoomJoinUrl: string | null }>) {
    if (!zoomApi) return;
    for (const c of list) {
      if (ownsMeeting(c)) await quietly(log, 'Could not delete the Zoom meeting', () => zoomApi.deleteMeeting(c.zoomMeetingId!));
    }
  }

  function requireRemover(): DeleteAuthUser {
    if (!deleteAuthUser) throw new AppError(503, 'ACCOUNTS_NOT_CONFIGURED', 'Logins cannot be removed on this server');
    return deleteAuthUser;
  }

  app.delete('/v1/admin/courses/:id', { ...admin, schema: { params: id, response: ok } }, async (request) => {
    const [course] = await db.select().from(courses).where(eq(courses.id, request.params.id));
    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
    const classes = await db.select().from(liveClasses).where(eq(liveClasses.courseId, course.id));
    const classIds = classes.map((c) => c.id);
    const itsOrders = or(eq(orders.courseId, course.id), classIds.length ? inArray(orders.liveClassId, classIds) : undefined);
    const paid = await countSettled(db, itsOrders);
    if (paid) {
      throw new AppError(409, 'HAS_PAYMENTS', `${paid} paid order(s) for this course, so archive it instead (Status: Archived). Buyers keep access.`);
    }
    await db.transaction(async (tx) => {
      await tx.delete(orders).where(itsOrders);
      await tx.delete(courses).where(eq(courses.id, course.id));
    });
    await endMeetings(request.log, classes);
    await audit(request.profile.id, 'course.delete', 'course', course.id, { title: course.title });
    return { ok: true as const };
  });

  app.delete('/v1/admin/live-classes/:id', { ...admin, schema: { params: id, response: ok } }, async (request) => {
    const [c] = await db.select().from(liveClasses).where(eq(liveClasses.id, request.params.id));
    if (!c) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'Live class not found');
    const paid = await countSettled(db, eq(orders.liveClassId, c.id));
    if (paid) throw new AppError(409, 'HAS_PAYMENTS', `${paid} paid order(s) for this class. Cancel it instead.`);
    await db.transaction(async (tx) => {
      await tx.delete(orders).where(eq(orders.liveClassId, c.id));
      await tx.delete(liveClasses).where(eq(liveClasses.id, c.id));
    });
    await endMeetings(request.log, [c]);
    await audit(request.profile.id, 'live_class.delete', 'live_class', c.id, { title: c.title });
    return { ok: true as const };
  });

  app.delete('/v1/admin/batches/:id', { ...admin, schema: { params: id, response: ok } }, async (request) => {
    const [batch] = await db.select().from(batches).where(eq(batches.id, request.params.id));
    if (!batch) throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
    const sessions = await db.select().from(liveClasses).where(eq(liveClasses.batchId, batch.id));
    // Members, chat and sessions go with the batch.
    await db.delete(batches).where(eq(batches.id, batch.id));
    await endMeetings(request.log, sessions);
    await audit(request.profile.id, 'batch.delete', 'batch', batch.id, { name: batch.name });
    return { ok: true as const };
  });

  app.delete('/v1/admin/teachers/:id', { ...admin, schema: { params: id, response: ok } }, async (request) => {
    const [teacher] = await db.select().from(teachers).where(eq(teachers.id, request.params.id));
    if (!teacher) throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found');
    const [owned] = await db.select({ n: sql<number>`count(*)::int` }).from(batches).where(eq(batches.teacherId, teacher.id));
    if (owned!.n) {
      throw new AppError(409, 'TEACHER_HAS_BATCHES', `This teacher has ${owned!.n} batch(es). Give them to another teacher or delete them first.`);
    }
    const [login] = teacher.profileId ? await db.select().from(profiles).where(eq(profiles.id, teacher.profileId)) : [];
    // Courses and classes keep the shown name; their teacher link is cleared.
    await db.delete(teachers).where(eq(teachers.id, teacher.id));
    if (login?.role === 'teacher') {
      if (deleteAuthUser) await deleteAuthUser(login.id);
      else await db.update(profiles).set({ role: 'student' }).where(eq(profiles.id, login.id));
    }
    await audit(request.profile.id, 'teacher.delete', 'teacher', teacher.id, { name: teacher.fullName });
    return { ok: true as const };
  });

  app.delete('/v1/admin/students/:id', { ...admin, schema: { params: id, response: ok } }, async (request) => {
    const [student] = await db
      .select()
      .from(profiles)
      .where(and(eq(profiles.id, request.params.id), eq(profiles.role, 'student')));
    if (!student) throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
    const paid = await countSettled(db, eq(orders.userId, student.id));
    if (paid) {
      throw new AppError(409, 'HAS_PAYMENTS', `This student has ${paid} paid order(s). Block them instead to keep the payment records.`);
    }
    // The login goes, and with it the profile, access, batch places, unpaid orders and their messages.
    await requireRemover()(student.id);
    await audit(request.profile.id, 'student.delete', 'student', student.id, { name: student.fullName });
    return { ok: true as const };
  });
};
