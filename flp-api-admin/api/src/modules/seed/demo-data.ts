import { createHash } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  batchMembers,
  batchMessages,
  batches,
  categories,
  classRecordings,
  courseSections,
  courses,
  lessons,
  liveClasses,
  profiles,
  teachers,
} from '../../db/schema/index.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { ensureProfile, updateProfile } from '../profiles/profiles.repo.js';
import { ensureTeacherLogin } from '../teachers/teachers.repo.js';

// Sample catalog for local and demo servers. Safe to run again: rows are keyed by fixed ids,
// existing courses are left alone, and live class times are moved relative to "now".

// Stable UUID (v5 layout) derived from a readable key.
function seedId(key: string): string {
  const h = createHash('sha1').update(`flp-seed:${key}`).digest('hex').slice(0, 32).split('');
  h[12] = '5';
  h[16] = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

type SeedLesson = [title: string, minutes: number | null, freePreview?: boolean, body?: string];

interface SeedCourse {
  slug: string;
  category: string;
  title: string;
  shortDescription: string;
  description: string;
  instructor: string;
  pricePaise: number;
  validityDays: number | null;
  sections: Array<{ title: string; lessons: SeedLesson[] }>;
}

const CATEGORIES = [
  { slug: 'business', name: 'Business Growth', sortOrder: 0 },
  { slug: 'wellness', name: 'Health & Wellness', sortOrder: 1 },
  { slug: 'marketing', name: 'Digital Marketing', sortOrder: 2 },
  { slug: 'growth', name: 'Personal Development', sortOrder: 3 },
];

const text = (...paragraphs: string[]) => paragraphs.join('\n\n');

const COURSES: SeedCourse[] = [
  {
    slug: 'getting-started-with-flp',
    category: 'business',
    title: 'Getting Started with FLP',
    shortDescription: 'A free tour of how FLP courses and live classes work.',
    description: text(
      'New here? This short, free course shows you how to find courses, follow lessons, join live classes and ask doubts.',
      'Finish it in under 30 minutes and you will know your way around the app.',
    ),
    instructor: 'FLP Team',
    pricePaise: 0,
    validityDays: null,
    sections: [
      {
        title: 'Welcome',
        lessons: [
          ['Welcome to FLP', 3, true],
          ['How lessons and progress work', 5],
          ['Asking good doubts', null, false, text(
            'Doubts are shared with everyone in the course, so a clear question helps others too.',
            'Say which lesson you are on, what you tried, and where you got stuck.',
          )],
        ],
      },
      {
        title: 'Live classes',
        lessons: [
          ['Joining your first live class', 4],
          ['Making the most of live Q&A', 6],
        ],
      },
    ],
  },
  {
    slug: 'start-your-home-business',
    category: 'business',
    title: 'Start Your Home Business',
    shortDescription: 'Plan, price and launch a small business from home in 30 days.',
    description: text(
      'A practical, step-by-step course for first-time entrepreneurs.',
      'You will pick a product, find your first customers, set prices that make sense, and build a weekly routine you can keep.',
    ),
    instructor: 'Meera Kapoor',
    pricePaise: 199900,
    validityDays: 365,
    sections: [
      {
        title: 'Foundations',
        lessons: [
          ['Welcome and what you will build', 3, true],
          ['Choosing what to sell', 12],
          ['Finding your first 10 customers', 14],
          ['Pricing basics', null, false, text(
            'Start from your costs: what you pay for the product, delivery and your time.',
            'Add a margin you are comfortable with, then compare with two or three similar sellers.',
            'Round to a simple number and test it with your first customers.',
          )],
        ],
      },
      {
        title: 'Daily habits',
        lessons: [
          ['Planning your week', 9],
          ['Tracking sales in a simple sheet', 11],
          ['Following up without being pushy', 10],
          ['Your 30-day checklist', null, false, text(
            'Week 1: product and price. Week 2: first customers. Week 3: follow-ups. Week 4: review and repeat.',
          )],
        ],
      },
    ],
  },
  {
    slug: 'nutrition-basics',
    category: 'wellness',
    title: 'Nutrition Basics for Busy People',
    shortDescription: 'Simple, Indian-kitchen friendly eating habits that stick.',
    description: text(
      'No fad diets. Learn how to build balanced plates with food you already cook,',
      'read labels quickly, and plan a week of meals in 20 minutes.',
    ),
    instructor: 'Dr. Anil Rao',
    pricePaise: 99900,
    validityDays: 180,
    sections: [
      {
        title: 'The balanced plate',
        lessons: [
          ['Why habits beat diets', 5, true],
          ['Protein in a vegetarian kitchen', 13],
          ['Reading food labels in 30 seconds', 8],
        ],
      },
      {
        title: 'Planning',
        lessons: [
          ['A 20-minute weekly meal plan', 15],
          ['Healthy snacks for long days', 7],
          ['Your grocery list template', null, false, text(
            'Staples: dal, rice or millets, atta, seasonal vegetables, fruit, curd, nuts.',
            'Add one new vegetable each week.',
          )],
        ],
      },
    ],
  },
  {
    slug: 'social-media-selling',
    category: 'marketing',
    title: 'Social Media Selling',
    shortDescription: 'Turn Instagram and WhatsApp into a steady source of orders.',
    description: text(
      'Learn to post with a plan, write captions that sell, use WhatsApp catalogues,',
      'and reply to enquiries in a way that turns them into orders.',
    ),
    instructor: 'Priya Nair',
    pricePaise: 149900,
    validityDays: null,
    sections: [
      {
        title: 'Getting noticed',
        lessons: [
          ['What to post (and what not to)', 6, true],
          ['Reels that people finish watching', 14],
          ['Captions that sell', 10],
        ],
      },
      {
        title: 'Turning followers into buyers',
        lessons: [
          ['Setting up a WhatsApp catalogue', 9],
          ['Replying to enquiries', 11],
          ['A weekly content calendar', null, false, text(
            'Mon: tip. Wed: product story. Fri: customer review. Sun: behind the scenes.',
          )],
        ],
      },
    ],
  },
  {
    slug: 'confident-public-speaking',
    category: 'growth',
    title: 'Confident Public Speaking',
    shortDescription: 'Speak clearly in meetings, on video and on stage.',
    description: text(
      'Overcome nerves, structure what you say, and practise with short daily drills.',
      'Ends with a 3-minute talk you can give anywhere.',
    ),
    instructor: 'Rohan Mehta',
    pricePaise: 249900,
    validityDays: 365,
    sections: [
      {
        title: 'Calm and clear',
        lessons: [
          ['Where nervousness comes from', 7, true],
          ['Breathing and pace', 9],
          ['The 3-part structure', 12],
        ],
      },
      {
        title: 'Practice',
        lessons: [
          ['Speaking on camera', 10],
          ['Handling questions', 11],
          ['Your 3-minute talk', 15],
        ],
      },
    ],
  },
];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const LIVE_CLASSES = [
  { key: 'live-now', course: 'start-your-home-business', title: 'Live Q&A: Your first 30 days', offset: -5 * 60 * 1000, minutes: 60, price: null, past: false },
  { key: 'reels', course: 'social-media-selling', title: 'Reels workshop', offset: 2 * HOUR, minutes: 90, price: null, past: false },
  { key: 'meal-plan', course: 'nutrition-basics', title: 'Plan your week of meals, live', offset: DAY + 2 * HOUR, minutes: 60, price: null, past: false },
  { key: 'goals', course: null, title: 'Goal-setting masterclass', offset: 3 * DAY, minutes: 90, price: 49900, past: false },
  { key: 'kickoff', course: 'start-your-home-business', title: 'Course kick-off session', offset: -3 * DAY, minutes: 60, price: null, past: true },
] as const;

// Teachers by the name used on courses. Each logs in to the admin panel with this email and the
// demo teacher password; Meera is the main demo teacher.
const TEACHERS: Record<string, { email: string; headline: string }> = {
  'Meera Kapoor': { email: 'teacher@flp.com', headline: 'Business coach · 12 years teaching first-time founders' },
};
const teacherEmail = (name: string) =>
  TEACHERS[name]?.email ??
  `${name.replace(/^dr\.?\s+/i, '').toLowerCase().split(' ')[0]!.replace(/[^a-z]/g, '')}@teachers.flp.com`;

// The demo batch: 9876543210 is the demo student who logs in to the app.
const BATCH_STUDENTS = [
  { phone: '+919876543210', fullName: 'Asha Verma' },
  { phone: '+919876500001', fullName: 'Ravi Kumar' },
  { phone: '+919876500002', fullName: 'Priya Shah' },
  { phone: '+919876500003', fullName: 'Imran Khan' },
];
const IST_MS = 330 * 60 * 1000;

// 7:30 PM India time, `daysAhead` days after `now`.
function eveningIst(now: number, daysAhead: number): Date {
  const ist = new Date(now + IST_MS + daysAhead * DAY);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 19, 30) - IST_MS);
}

async function seedTeachers(db: Db, names: string[], provision?: ProvisionAuthUser) {
  const ids = new Map<string, string>();
  for (const name of names) {
    const email = teacherEmail(name);
    // The 0003 migration may already have made a teacher from the typed name (without an email).
    const [existing] = await db
      .select()
      .from(teachers)
      .where(sql`lower(${teachers.email}) = ${email} or (${teachers.fullName} = ${name} and ${teachers.email} is null)`)
      .limit(1);
    const [teacher] = existing
      ? await db
          .update(teachers)
          .set({ email, headline: existing.headline || (TEACHERS[name]?.headline ?? '') })
          .where(eq(teachers.id, existing.id))
          .returning()
      : await db
          .insert(teachers)
          .values({ id: seedId(`teacher:${name}`), fullName: name, email, headline: TEACHERS[name]?.headline ?? '' })
          .returning();
    if (provision) await ensureTeacherLogin(db, teacher!, provision);
    ids.set(name, teacher!.id);
    await db.update(courses).set({ teacherId: teacher!.id }).where(and(eq(courses.instructorName, name), isNull(courses.teacherId)));
    await db
      .update(liveClasses)
      .set({ teacherId: teacher!.id })
      .where(and(eq(liveClasses.instructorName, name), isNull(liveClasses.teacherId)));
  }
  return ids;
}

async function seedStudent(db: Db, provision: ProvisionAuthUser, s: { phone: string; fullName: string }) {
  const [existing] = await db.select().from(profiles).where(eq(profiles.phone, s.phone));
  const id = existing?.id ?? (await provision({ phone: s.phone }));
  const profile = await ensureProfile(db, { id, phone: s.phone, email: null });
  // Keep a name the student chose; fill in a missing or obviously unfinished one.
  if (!profile.fullName || profile.fullName.trim().length < 3) await updateProfile(db, id, { fullName: s.fullName });
  return id;
}

async function seedBatch(db: Db, now: number, teacherId: string, provision: ProvisionAuthUser) {
  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, teacherId));
  const batchId = seedId('batch:home-business-evening');
  await db
    .insert(batches)
    .values({
      id: batchId,
      name: 'Home Business — Evening Batch',
      description: 'Live classes Mon, Wed and Fri at 7:30 PM, plus a private group with your teacher.',
      courseId: seedId('course:start-your-home-business'),
      teacherId,
      startsOn: new Date(now - 7 * DAY).toISOString().slice(0, 10),
      capacity: 5,
    })
    .onConflictDoNothing();

  const studentIds: string[] = [];
  for (const s of BATCH_STUDENTS) {
    const userId = await seedStudent(db, provision, s);
    studentIds.push(userId);
    await db.insert(batchMembers).values({ batchId, userId }).onConflictDoNothing();
  }

  // One class on now (so Join works), one finished with a recording, and the next few evenings.
  const sessions = [
    { key: 'past', title: 'Class 1: Choosing what to sell', startsAt: eveningIst(now, -2), ended: true },
    { key: 'now', title: 'Class 2: Pricing your product', startsAt: new Date(now - 10 * 60 * 1000), ended: false },
    { key: 'next-1', title: 'Class 3: Your first 10 customers', startsAt: eveningIst(now, 2), ended: false },
    { key: 'next-2', title: 'Class 4: Selling on WhatsApp', startsAt: eveningIst(now, 4), ended: false },
    { key: 'next-3', title: 'Class 5: Simple bookkeeping', startsAt: eveningIst(now, 7), ended: false },
  ];
  for (const session of sessions) {
    const values = {
      id: seedId(`batch-session:${session.key}`),
      batchId,
      teacherId,
      instructorName: teacher!.fullName,
      title: session.title,
      description: 'Live on Zoom. Joining opens 10 minutes before the start.',
      startsAt: session.startsAt,
      durationMinutes: 60,
      status: session.ended ? ('ended' as const) : ('scheduled' as const),
    };
    await db
      .insert(liveClasses)
      .values(values)
      .onConflictDoUpdate({
        target: liveClasses.id,
        set: { startsAt: values.startsAt, status: values.status, extendedMinutes: 0, endedAt: null, updatedAt: sql`now()` },
      });
  }
  const pastId = seedId('batch-session:past');
  const pastStart = sessions[0]!.startsAt;
  await db
    .insert(classRecordings)
    .values({
      id: seedId('recording:past'),
      liveClassId: pastId,
      zoomFileId: 'demo-recording-class-1',
      recordingType: 'shared_screen_with_speaker_view',
      startedAt: pastStart,
      endedAt: new Date(pastStart.getTime() + 58 * 60 * 1000),
      status: 'ready',
      bunnyVideoId: 'demo-recording-class-1',
    })
    .onConflictDoNothing();

  // A short chat, only the first time.
  const [anyMessage] = await db.select({ id: batchMessages.id }).from(batchMessages).where(eq(batchMessages.batchId, batchId)).limit(1);
  if (!anyMessage && teacher?.profileId) {
    const [asha, ravi] = studentIds;
    const at = (minutesAgo: number) => new Date(now - minutesAgo * 60 * 1000);
    await db.insert(batchMessages).values({
      batchId,
      senderId: teacher.profileId,
      kind: 'announcement',
      body: 'Welcome to the Evening Batch! Classes are Mon, Wed and Fri at 7:30 PM. Week 1 notes: https://flpworldwide.com/notes/week-1',
      createdAt: at(60 * 24 * 2),
    });
    const [question] = await db
      .insert(batchMessages)
      .values({ batchId, senderId: asha!, kind: 'to_teacher', body: 'Ma’am, how do I decide the price for my first product?', createdAt: at(60 * 5) })
      .returning();
    await db.insert(batchMessages).values([
      {
        batchId,
        senderId: teacher.profileId,
        kind: 'to_student',
        recipientId: asha!,
        replyToId: question!.id,
        body: 'Start from your costs, then look at 3 competitors. We will practise this in today’s class.',
        createdAt: at(60 * 4),
      },
      { batchId, senderId: ravi!, kind: 'to_teacher', body: 'I will be 10 minutes late today.', createdAt: at(60 * 2) },
      {
        batchId,
        senderId: teacher.profileId,
        kind: 'announcement',
        body: 'Class 2 has started. Join from the Live tab.',
        createdAt: at(8),
      },
    ]);
  }
  return { batchId, members: studentIds.length, sessions: sessions.length };
}

export async function seedDemoData(
  db: Db,
  opts: { now?: Date; provision?: ProvisionAuthUser } = {},
): Promise<{ courses: number; liveClasses: number; teachers: number; batch: { members: number; sessions: number } | null }> {
  const now = (opts.now ?? new Date()).getTime();

  for (const c of CATEGORIES) {
    await db.insert(categories).values(c).onConflictDoNothing({ target: categories.slug });
  }
  const categoryIds = new Map(
    (await db.select({ id: categories.id, slug: categories.slug }).from(categories)).map((c) => [c.slug, c.id]),
  );

  for (const c of COURSES) {
    const courseId = seedId(`course:${c.slug}`);
    await db
      .insert(courses)
      .values({
        id: courseId,
        slug: c.slug,
        categoryId: categoryIds.get(c.category) ?? null,
        title: c.title,
        shortDescription: c.shortDescription,
        description: c.description,
        instructorName: c.instructor,
        pricePaise: c.pricePaise,
        validityDays: c.validityDays,
        status: 'published',
        publishedAt: new Date(now),
      })
      .onConflictDoNothing();

    for (const [sectionIndex, section] of c.sections.entries()) {
      const sectionId = seedId(`section:${c.slug}:${sectionIndex}`);
      await db
        .insert(courseSections)
        .values({ id: sectionId, courseId, title: section.title, sortOrder: sectionIndex })
        .onConflictDoNothing();
      for (const [lessonIndex, [title, minutes, freePreview, body]] of section.lessons.entries()) {
        await db
          .insert(lessons)
          .values({
            id: seedId(`lesson:${c.slug}:${sectionIndex}:${lessonIndex}`),
            sectionId,
            title,
            type: body ? 'text' : 'video',
            body: body ?? null,
            bunnyVideoId: body ? null : `sample-${c.slug}-${sectionIndex}-${lessonIndex}`,
            durationSeconds: minutes === null ? null : minutes * 60,
            isFreePreview: freePreview ?? false,
            sortOrder: lessonIndex,
          })
          .onConflictDoNothing();
      }
    }
  }

  for (const l of LIVE_CLASSES) {
    const values = {
      id: seedId(`live:${l.key}`),
      courseId: l.course ? seedId(`course:${l.course}`) : null,
      title: l.title,
      description: 'Bring your questions. The session is recorded for students of the course.',
      instructorName: l.course ? COURSES.find((c) => c.slug === l.course)!.instructor : 'Meera Kapoor',
      startsAt: new Date(now + l.offset),
      durationMinutes: l.minutes,
      pricePaise: l.price,
      status: l.past ? ('ended' as const) : ('scheduled' as const),
    };
    await db
      .insert(liveClasses)
      .values(values)
      .onConflictDoUpdate({
        target: liveClasses.id,
        set: { startsAt: values.startsAt, status: values.status, updatedAt: sql`now()` },
      });
  }

  const names = [...new Set([...COURSES.map((c) => c.instructor), 'Meera Kapoor'])];
  const teacherIds = await seedTeachers(db, names, opts.provision);
  const batch = opts.provision ? await seedBatch(db, now, teacherIds.get('Meera Kapoor')!, opts.provision) : null;

  const [{ count }] = (await db
    .select({ count: sql<number>`count(*)::int` })
    .from(courses)
    .where(eq(courses.status, 'published'))) as [{ count: number }];
  return { courses: count, liveClasses: LIVE_CLASSES.length, teachers: names.length, batch };
}
