import { randomUUID } from 'node:crypto';
import type { Db } from '../../src/db/client.js';
import {
  batchMembers,
  batches,
  categories,
  courseSections,
  courses,
  enrollments,
  lessonProgress,
  lessons,
  liveClasses,
  orders,
  teachers,
  type Course,
  type Lesson,
  type LiveClass,
} from '../../src/db/schema/index.js';
import { ensureProfile, setProfileRole, updateProfile } from '../../src/modules/profiles/profiles.repo.js';
import { createAuthUser } from '../setup/db.js';
import type { TestContext } from './app.js';

export interface TestUser {
  id: string;
  token: string;
  headers: { authorization: string };
}

export async function createStudent(
  ctx: TestContext,
  opts: { fullName?: string | null; phone?: string } = {},
): Promise<TestUser> {
  const id = await createAuthUser(ctx.db);
  await ensureProfile(ctx.db, { id, phone: opts.phone ?? null, email: null });
  const fullName = opts.fullName === undefined ? 'Asha Verma' : opts.fullName;
  if (fullName) await updateProfile(ctx.db, id, { fullName });
  const token = await ctx.keys.signToken({ sub: id });
  return { id, token, headers: { authorization: `Bearer ${token}` } };
}

export async function createAdmin(ctx: TestContext, fullName = 'Ravi Admin'): Promise<TestUser> {
  const user = await createStudent(ctx, { fullName });
  await setProfileRole(ctx.db, user.id, 'admin');
  return user;
}

export interface TestTeacher extends TestUser {
  teacherId: string;
}

// A teacher with a login (profile role teacher).
export async function createTeacher(
  ctx: TestContext,
  opts: { fullName?: string; email?: string; zoomUser?: string | null } = {},
): Promise<TestTeacher> {
  const fullName = opts.fullName ?? 'Meera Kapoor';
  const email = opts.email ?? `${randomUUID().slice(0, 8)}@teachers.flp.test`;
  const id = await createAuthUser(ctx.db);
  await ensureProfile(ctx.db, { id, phone: null, email });
  await updateProfile(ctx.db, id, { fullName });
  await setProfileRole(ctx.db, id, 'teacher');
  const [teacher] = await ctx.db
    .insert(teachers)
    .values({ fullName, email, profileId: id, zoomUser: opts.zoomUser ?? null })
    .returning();
  const token = await ctx.keys.signToken({ sub: id });
  return { id, teacherId: teacher!.id, token, headers: { authorization: `Bearer ${token}` } };
}

export async function createCategory(db: Db, name = 'Business', slug = 'business') {
  const [row] = await db.insert(categories).values({ name, slug }).returning();
  return row!;
}

export interface LessonInput {
  title: string;
  type?: Lesson['type'];
  durationSeconds?: number | null;
  isFreePreview?: boolean;
  body?: string | null;
}

export interface CourseInput {
  title?: string;
  slug?: string;
  pricePaise?: number;
  status?: Course['status'];
  validityDays?: number | null;
  categoryId?: string | null;
  teacherId?: string | null;
  sections?: Array<{ title: string; lessons: LessonInput[] }>;
}

export interface TestCourse {
  course: Course;
  lessons: Lesson[];
}

const defaultSections: CourseInput['sections'] = [
  {
    title: 'Getting started',
    lessons: [
      { title: 'Welcome', durationSeconds: 120, isFreePreview: true },
      { title: 'Your first step', durationSeconds: 600 },
    ],
  },
  {
    title: 'Going deeper',
    lessons: [
      { title: 'Reading notes', type: 'text', durationSeconds: null, body: 'Read this carefully.' },
      { title: 'Practice', durationSeconds: 900 },
    ],
  },
];

export async function createCourse(db: Db, input: CourseInput = {}): Promise<TestCourse> {
  const slug = input.slug ?? `course-${randomUUID().slice(0, 8)}`;
  const [course] = await db
    .insert(courses)
    .values({
      title: input.title ?? 'Start Your Home Business',
      slug,
      shortDescription: 'Short description',
      description: 'Long description',
      instructorName: 'Meera Kapoor',
      pricePaise: input.pricePaise ?? 199900,
      validityDays: input.validityDays ?? null,
      status: input.status ?? 'published',
      publishedAt: (input.status ?? 'published') === 'published' ? new Date() : null,
      categoryId: input.categoryId ?? null,
      teacherId: input.teacherId ?? null,
    })
    .returning();

  const created: Lesson[] = [];
  for (const [sectionIndex, section] of (input.sections ?? defaultSections)!.entries()) {
    const [row] = await db
      .insert(courseSections)
      .values({ courseId: course!.id, title: section.title, sortOrder: sectionIndex })
      .returning();
    for (const [lessonIndex, lesson] of section.lessons.entries()) {
      const [lessonRow] = await db
        .insert(lessons)
        .values({
          sectionId: row!.id,
          title: lesson.title,
          type: lesson.type ?? 'video',
          durationSeconds: lesson.durationSeconds === undefined ? 300 : lesson.durationSeconds,
          isFreePreview: lesson.isFreePreview ?? false,
          body: lesson.body ?? null,
          bunnyVideoId: (lesson.type ?? 'video') === 'video' ? `bunny-${lessonIndex}` : null,
          sortOrder: lessonIndex,
        })
        .returning();
      created.push(lessonRow!);
    }
  }
  return { course: course!, lessons: created };
}

export async function enroll(
  db: Db,
  input: {
    userId: string;
    courseId?: string;
    liveClassId?: string;
    expiresAt?: Date | null;
    status?: 'active' | 'revoked';
  },
) {
  const [row] = await db
    .insert(enrollments)
    .values({
      userId: input.userId,
      courseId: input.courseId ?? null,
      liveClassId: input.liveClassId ?? null,
      source: 'admin_assigned',
      status: input.status ?? 'active',
      expiresAt: input.expiresAt ?? null,
    })
    .returning();
  return row!;
}

export async function completeLesson(db: Db, userId: string, lessonId: string) {
  await db.insert(lessonProgress).values({ userId, lessonId, positionSeconds: 0, completedAt: new Date() });
}

export async function createLiveClass(
  db: Db,
  input: {
    courseId?: string | null;
    title?: string;
    startsAt?: Date;
    durationMinutes?: number;
    pricePaise?: number | null;
    status?: LiveClass['status'];
    zoomMeetingId?: string | null;
    zoomPasscode?: string | null;
    zoomJoinUrl?: string | null;
    teacherId?: string | null;
    batchId?: string | null;
    extendedMinutes?: number;
  } = {},
): Promise<LiveClass> {
  const [row] = await db
    .insert(liveClasses)
    .values({
      courseId: input.courseId ?? null,
      title: input.title ?? 'Live doubt session',
      description: 'Bring your questions.',
      instructorName: 'Meera Kapoor',
      startsAt: input.startsAt ?? new Date(Date.now() + 60 * 60 * 1000),
      durationMinutes: input.durationMinutes ?? 60,
      pricePaise:
        input.pricePaise === undefined ? (input.courseId || input.batchId ? null : 49900) : input.pricePaise,
      status: input.status ?? 'scheduled',
      zoomMeetingId: input.zoomMeetingId ?? null,
      zoomPasscode: input.zoomPasscode ?? null,
      zoomJoinUrl: input.zoomJoinUrl ?? null,
      teacherId: input.teacherId ?? null,
      batchId: input.batchId ?? null,
      extendedMinutes: input.extendedMinutes ?? 0,
    })
    .returning();
  return row!;
}

export const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

export async function createPaidOrder(
  db: Db,
  input: { userId: string; courseId?: string; liveClassId?: string; amountPaise: number; paidAt?: Date },
) {
  const [row] = await db
    .insert(orders)
    .values({
      userId: input.userId,
      courseId: input.courseId ?? null,
      liveClassId: input.liveClassId ?? null,
      amountPaise: input.amountPaise,
      provider: 'razorpay',
      status: 'paid',
      paidAt: input.paidAt ?? new Date(),
      razorpayOrderId: `order_${randomUUID().slice(0, 12)}`,
    })
    .returning();
  return row!;
}

export async function createBatch(
  db: Db,
  input: { teacherId: string; courseId?: string | null; name?: string; capacity?: number | null },
) {
  const [row] = await db
    .insert(batches)
    .values({
      name: input.name ?? 'Evening Batch',
      teacherId: input.teacherId,
      courseId: input.courseId ?? null,
      startsOn: new Date().toISOString().slice(0, 10),
      capacity: input.capacity ?? null,
    })
    .returning();
  return row!;
}

export async function addMember(db: Db, batchId: string, userId: string) {
  await db.insert(batchMembers).values({ batchId, userId });
}
