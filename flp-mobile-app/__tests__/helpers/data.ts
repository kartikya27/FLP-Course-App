import type { Batch, BatchMessage, CourseCard, CourseDetail, DoubtDetail, LiveClass, MyCourse } from '../../src/api/types';

export function courseCard(overrides: Partial<CourseCard> = {}): CourseCard {
  return {
    id: 'course-1',
    slug: 'start-your-home-business',
    title: 'Start Your Home Business',
    shortDescription: 'Plan, price and launch.',
    thumbnailUrl: null,
    instructorName: 'Meera Kapoor',
    pricePaise: 199900,
    validityDays: 365,
    category: { name: 'Business Growth', slug: 'business' },
    lessonCount: 4,
    totalDurationSeconds: 1620,
    isEnrolled: false,
    ...overrides,
  };
}

export function courseDetail(overrides: Partial<CourseDetail> = {}): CourseDetail {
  return {
    ...courseCard(),
    description: 'A practical course.',
    expiresAt: null,
    progress: null,
    sections: [
      {
        id: 's1',
        title: 'Foundations',
        lessons: [
          { id: 'l1', title: 'Welcome', type: 'video', durationSeconds: 180, isFreePreview: true, isLocked: false, lockReason: null, isCompleted: false },
          { id: 'l2', title: 'Choosing what to sell', type: 'video', durationSeconds: 720, isFreePreview: false, isLocked: true, lockReason: 'buy', isCompleted: false },
        ],
      },
      {
        id: 's2',
        title: 'Daily habits',
        lessons: [
          { id: 'l3', title: 'Pricing basics', type: 'text', durationSeconds: null, isFreePreview: false, isLocked: true, lockReason: 'buy', isCompleted: false },
          { id: 'l4', title: 'Planning your week', type: 'video', durationSeconds: 540, isFreePreview: false, isLocked: true, lockReason: 'buy', isCompleted: false },
        ],
      },
    ],
    liveClasses: [],
    ...overrides,
  };
}

export function enrolledDetail(): CourseDetail {
  const base = courseDetail({ isEnrolled: true, progress: { completedLessons: 1, totalLessons: 4 } });
  return {
    ...base,
    sections: base.sections.map(s => ({
      ...s,
      lessons: s.lessons.map(l => ({ ...l, isLocked: false, isCompleted: l.id === 'l1' })),
    })),
  };
}

export function myCourse(overrides: Partial<MyCourse> = {}): MyCourse {
  return {
    course: courseCard({ isEnrolled: true }),
    progress: { completedLessons: 1, totalLessons: 4 },
    nextLessonId: 'l2',
    expiresAt: null,
    ...overrides,
  };
}

export function liveClass(overrides: Partial<LiveClass> = {}): LiveClass {
  return {
    id: 'live-1',
    title: 'Live Q&A: Your first 30 days',
    description: 'Bring your questions.',
    instructorName: 'Meera Kapoor',
    startsAt: '2026-10-29T14:00:00.000Z',
    endsAt: '2026-10-29T15:00:00.000Z',
    durationMinutes: 60,
    status: 'scheduled',
    course: { id: 'course-1', slug: 'start-your-home-business', title: 'Start Your Home Business' },
    pricePaise: null,
    hasAccess: true,
    canJoin: false,
    joinOpensAt: '2026-10-29T13:50:00.000Z',
    ...overrides,
  };
}

export function doubtDetail(overrides: Partial<DoubtDetail> = {}): DoubtDetail {
  return {
    id: 'd1',
    title: 'How do I start?',
    bodyPreview: 'I am stuck at the first step.',
    body: 'I am stuck at the first step.',
    status: 'answered',
    replyCount: 2,
    lesson: { id: 'l2', title: 'Choosing what to sell' },
    author: { displayName: 'Asha V.', isStaff: false },
    isMine: true,
    createdAt: '2026-10-29T09:00:00.000Z',
    lastActivityAt: '2026-10-29T10:00:00.000Z',
    course: { id: 'course-1', title: 'Start Your Home Business' },
    replies: [
      { id: 'r1', body: 'Same question here', author: { displayName: 'Ravi', isStaff: false }, isMine: false, createdAt: '2026-10-29T09:30:00.000Z' },
      { id: 'r2', body: 'Start with lesson two.', author: { displayName: 'Meera Kapoor', isStaff: true }, isMine: false, createdAt: '2026-10-29T10:00:00.000Z' },
    ],
    ...overrides,
  };
}

export function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: 'batch-1',
    name: 'Home Business — Evening Batch',
    description: 'Live classes Mon, Wed and Fri at 7:30 PM.',
    course: { id: 'course-1', slug: 'start-your-home-business', title: 'Start Your Home Business' },
    teacher: { id: 't1', fullName: 'Meera Kapoor', headline: 'Business coach', photoUrl: null },
    startsOn: '2026-11-18',
    endsOn: null,
    status: 'active',
    nextClass: {
      id: 'live-2',
      title: 'Class 2: Pricing your product',
      startsAt: '2026-11-25T14:00:00.000Z',
      endsAt: '2026-11-25T15:00:00.000Z',
      status: 'live',
      canJoin: true,
      recordingCount: 0,
    },
    unreadCount: 2,
    lastMessage: { body: 'Class 2 has started.', at: '2026-11-25T14:02:00.000Z', fromTeacher: true },
    ...overrides,
  };
}

export function batchMessage(overrides: Partial<BatchMessage> = {}): BatchMessage {
  return {
    id: 'm1',
    kind: 'announcement',
    body: 'Week 1 notes: https://flpworldwide.com/notes/week-1',
    createdAt: '2026-11-25T10:00:00.000Z',
    mine: false,
    isPrivate: false,
    sender: { name: 'Meera Kapoor', isTeacher: true },
    replyTo: null,
    ...overrides,
  };
}
