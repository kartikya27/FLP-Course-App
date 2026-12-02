import { aliasedTable, and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  courseSections,
  courses,
  doubtReplies,
  doubts,
  lessons,
  profiles,
  type Profile,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { activeCourseEnrollment } from '../access/access.repo.js';
import { taughtCourseIds, teachesCourse } from '../access/teaching.js';
import { publicAuthor } from './display-name.js';

const PAGE_SIZE = 20;
const authorSchema = z.object({ displayName: z.string(), isStaff: z.boolean() });
const doubtItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  bodyPreview: z.string(),
  status: z.enum(['open', 'answered']),
  replyCount: z.number().int(),
  lesson: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  author: authorSchema,
  isMine: z.boolean(),
  createdAt: z.date(),
  lastActivityAt: z.date(),
});


// Who may read a course's Q&A: its students, its teachers and the admin. Returns whether this
// person answers as FLP staff.
async function requireCourseAccess(db: Db, profile: Profile, courseId: string) {
  const [course] = await db
    .select({ id: courses.id, title: courses.title })
    .from(courses)
    .where(and(eq(courses.id, courseId), inArray(courses.status, ['published', 'archived'])));
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'This course is not available');
  if (profile.role === 'admin') return { ...course, isStaff: true };
  if (await teachesCourse(db, profile, courseId)) return { ...course, isStaff: true };
  if (!(await activeCourseEnrollment(db, profile.id, courseId))) {
    throw new AppError(403, 'NO_ACCESS', "Buy the course to see its Q&A");
  }
  return { ...course, isStaff: false };
}

const replyCount = sql<number>`(select count(*)::int from ${doubtReplies} where ${doubtReplies.doubtId} = ${doubts.id})`;

function doubtRows(db: Db) {
  return db
    .select({
      doubt: doubts,
      authorName: profiles.fullName,
      authorRole: profiles.role,
      lessonTitle: lessons.title,
      courseTitle: courses.title,
      replyCount,
    })
    .from(doubts)
    .innerJoin(profiles, eq(doubts.authorId, profiles.id))
    .innerJoin(courses, eq(doubts.courseId, courses.id))
    .leftJoin(lessons, eq(doubts.lessonId, lessons.id))
    .$dynamic();
}

type DoubtRow = Awaited<ReturnType<ReturnType<typeof doubtRows>['execute']>>[number];

function toItem(row: DoubtRow, me: string) {
  const d = row.doubt;
  return {
    id: d.id,
    title: d.title,
    bodyPreview: d.body.length > 160 ? `${d.body.slice(0, 157)}...` : d.body,
    status: d.status,
    replyCount: row.replyCount,
    lesson: d.lessonId && row.lessonTitle ? { id: d.lessonId, title: row.lessonTitle } : null,
    author: publicAuthor({ fullName: row.authorName, role: row.authorRole }),
    isMine: d.authorId === me,
    createdAt: d.createdAt,
    lastActivityAt: d.lastActivityAt,
  };
}

export const doubtsRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.get(
    '/v1/courses/:courseId/doubts',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ courseId: z.uuid() }),
        querystring: z.object({
          filter: z.enum(['all', 'mine']).default('all'),
          page: z.coerce.number().int().min(1).max(1000).default(1),
        }),
        response: {
          200: z.object({ items: z.array(doubtItemSchema), page: z.number().int(), pageSize: z.number().int() }),
        },
      },
    },
    async (request) => {
      const { courseId } = request.params;
      const { filter, page } = request.query;
      await requireCourseAccess(db, request.profile, courseId);
      const found = await doubtRows(db)
        .where(
          and(
            eq(doubts.courseId, courseId),
            filter === 'mine' ? eq(doubts.authorId, request.profile.id) : undefined,
          ),
        )
        .orderBy(desc(doubts.lastActivityAt))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      return { items: found.map((r) => toItem(r, request.profile.id)), page, pageSize: PAGE_SIZE };
    },
  );

  app.post(
    '/v1/courses/:courseId/doubts',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ courseId: z.uuid() }),
        body: z.object({
          title: z.string().trim().min(5, 'Title must be 5–150 characters').max(150, 'Title must be 5–150 characters'),
          body: z.string().trim().min(10, 'Details must be 10–2000 characters').max(2000, 'Details must be 10–2000 characters'),
          lessonId: z.uuid().optional(),
        }),
        response: { 201: doubtItemSchema },
      },
    },
    async (request, reply) => {
      const { courseId } = request.params;
      await requireCourseAccess(db, request.profile, courseId);
      const { title, body, lessonId } = request.body;
      if (lessonId) {
        const [lesson] = await db
          .select({ id: lessons.id })
          .from(lessons)
          .innerJoin(courseSections, eq(lessons.sectionId, courseSections.id))
          .where(and(eq(lessons.id, lessonId), eq(courseSections.courseId, courseId)));
        if (!lesson) throw new AppError(400, 'VALIDATION_ERROR', 'That lesson is not part of this course');
      }
      const [created] = await db
        .insert(doubts)
        .values({ courseId, lessonId: lessonId ?? null, authorId: request.profile.id, title, body })
        .returning();
      const [row] = await doubtRows(db).where(eq(doubts.id, created!.id));
      return reply.status(201).send(toItem(row!, request.profile.id));
    },
  );

  async function loadDoubt(profile: Profile, id: string) {
    const [row] = await doubtRows(db).where(eq(doubts.id, id));
    if (!row) throw new AppError(404, 'DOUBT_NOT_FOUND', 'This doubt was not found');
    const { isStaff } = await requireCourseAccess(db, profile, row.doubt.courseId);
    return { ...row, isStaff };
  }

  app.get(
    '/v1/doubts/:id',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ id: z.uuid() }),
        response: {
          200: doubtItemSchema.extend({
            body: z.string(),
            course: z.object({ id: z.uuid(), title: z.string() }),
            replies: z.array(
              z.object({ id: z.uuid(), body: z.string(), author: authorSchema, isMine: z.boolean(), createdAt: z.date() }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const row = await loadDoubt(request.profile, request.params.id);
      const author = aliasedTable(profiles, 'reply_author');
      const replies = await db
        .select({ reply: doubtReplies, name: author.fullName, role: author.role })
        .from(doubtReplies)
        .innerJoin(author, eq(doubtReplies.authorId, author.id))
        .where(eq(doubtReplies.doubtId, row.doubt.id))
        .orderBy(doubtReplies.createdAt);
      return {
        ...toItem(row, request.profile.id),
        body: row.doubt.body,
        course: { id: row.doubt.courseId, title: row.courseTitle },
        replies: replies.map((r) => ({
          id: r.reply.id,
          body: r.reply.body,
          author: publicAuthor({ fullName: r.name, role: r.role }),
          isMine: r.reply.authorId === request.profile.id,
          createdAt: r.reply.createdAt,
        })),
      };
    },
  );

  app.post(
    '/v1/doubts/:id/replies',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ id: z.uuid() }),
        body: z.object({
          body: z.string().trim().min(1, 'Write a reply').max(2000, 'Replies can be up to 2000 characters'),
        }),
        response: {
          201: z.object({ id: z.uuid(), body: z.string(), author: authorSchema, isMine: z.boolean(), createdAt: z.date() }),
        },
      },
    },
    async (request, reply) => {
      const row = await loadDoubt(request.profile, request.params.id);
      // An admin's or the course teacher's reply answers the doubt.
      const isStaff = row.isStaff;
      const created = await db.transaction(async (tx) => {
        const [r] = await tx
          .insert(doubtReplies)
          .values({ doubtId: row.doubt.id, authorId: request.profile.id, body: request.body.body })
          .returning();
        await tx
          .update(doubts)
          .set({ lastActivityAt: sql`now()`, ...(isStaff ? { status: 'answered' as const } : {}) })
          .where(eq(doubts.id, row.doubt.id));
        return r!;
      });
      // Whoever asked hears about answers to their doubt.
      if (row.doubt.authorId !== request.profile.id) {
        await app.notifier.notify([row.doubt.authorId], {
          kind: 'doubt_reply',
          title: isStaff ? 'Your doubt was answered' : 'New reply to your doubt',
          body: `"${row.doubt.title}": ${request.body.body.length > 100 ? `${request.body.body.slice(0, 97)}…` : request.body.body}`,
          data: { screen: 'Doubt', doubtId: row.doubt.id, courseId: row.doubt.courseId },
        });
      }
      return reply.status(201).send({
        id: created.id,
        body: created.body,
        author: publicAuthor(request.profile),
        isMine: true,
        createdAt: created.createdAt,
      });
    },
  );

  // The admin or the course's teacher removes a doubt (spam, a duplicate); students remove their own.
  app.delete(
    '/v1/doubts/:id',
    { onRequest: app.authenticate, schema: { params: z.object({ id: z.uuid() }), response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const row = await loadDoubt(request.profile, request.params.id);
      if (!row.isStaff && row.doubt.authorId !== request.profile.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only delete your own doubts');
      }
      await db.delete(doubts).where(eq(doubts.id, row.doubt.id));
      return { ok: true as const };
    },
  );

  // A reply goes when its author, the course's teacher or the admin removes it.
  app.delete(
    '/v1/doubt-replies/:id',
    { onRequest: app.authenticate, schema: { params: z.object({ id: z.uuid() }), response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const [found] = await db.select().from(doubtReplies).where(eq(doubtReplies.id, request.params.id));
      if (!found) throw new AppError(404, 'REPLY_NOT_FOUND', 'This reply was not found');
      const row = await loadDoubt(request.profile, found.doubtId);
      if (!row.isStaff && found.authorId !== request.profile.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only delete your own replies');
      }
      await db.delete(doubtReplies).where(eq(doubtReplies.id, found.id));
      return { ok: true as const };
    },
  );

  // Doubts to answer: every course's for the admin, a teacher's own courses' for a teacher.
  app.get(
    '/v1/staff/doubts',
    {
      onRequest: [app.authenticate, app.requireStaff],
      schema: {
        querystring: z.object({ status: z.enum(['open', 'answered']).optional() }),
        response: {
          200: z.array(doubtItemSchema.extend({ course: z.object({ id: z.uuid(), title: z.string() }) })),
        },
      },
    },
    async (request) => {
      const found = await doubtRows(db)
        .where(
          and(
            request.query.status ? eq(doubts.status, request.query.status) : undefined,
            request.teacher ? sql`${doubts.courseId} in ${taughtCourseIds(request.profile.id)}` : undefined,
          ),
        )
        .orderBy(desc(doubts.lastActivityAt))
        .limit(50);
      return found.map((r) => ({
        ...toItem(r, request.profile.id),
        course: { id: r.doubt.courseId, title: r.courseTitle },
      }));
    },
  );

  app.get(
    '/v1/admin/doubts',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        querystring: z.object({ status: z.enum(['open', 'answered']).optional() }),
        response: {
          200: z.array(doubtItemSchema.extend({ course: z.object({ id: z.uuid(), title: z.string() }) })),
        },
      },
    },
    async (request) => {
      const found = await doubtRows(db)
        .where(request.query.status ? eq(doubts.status, request.query.status) : undefined)
        .orderBy(desc(doubts.lastActivityAt))
        .limit(50);
      return found.map((r) => ({
        ...toItem(r, request.profile.id),
        course: { id: r.doubt.courseId, title: r.courseTitle },
      }));
    },
  );
};
